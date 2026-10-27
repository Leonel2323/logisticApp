// Cycle de vie des conteneurs : arrivée (IN) puis sortie (OUT), statut explicite.
//
// Avant : un seul mouvement IN, créé quand le conteneur était « traité » (il partait avec son
// camion). Après :
// - IN  = arrivée sur le parc (créée avec le conteneur), séquence impaire ;
// - OUT = sortie, séquence paire ; seul un conteneur dont le dernier mouvement est une sortie
//   peut être « traité » ;
// - containers.status : en_attente → en_cours (sortie sans traitement) → traite. is_processed est
//   conservé et reste égal à (status = 'traite') : de nombreuses lectures s'y appuient encore.
//
// Données existantes : l'ancien IN (le traitement) devient la sortie OUT avec son véhicule, son
// chauffeur et sa mission (movement_id inchangé) ; une arrivée IN est reconstituée pour chaque
// conteneur, à sa date d'arrivée (au plus tard à sa première sortie). Le tout dans cette
// transaction : en cas d'incohérence, rien n'est écrit.
//
// L'historique est en ajout seul (trigger) : la migration lève la protection pour sa propre
// transaction seulement, comme le fait la remise à zéro des données de démo.

const STATUSES = ['en_attente', 'en_cours', 'traite'];
const SOURCES = ['app', 'import', 'migration'];

const quoted = (values) => values.map((value) => `'${value}'`).join(', ');

const LIFT_PROTECTION = "SELECT set_config('sobro.allow_history_reset', 'on', true)";

/**
 * Trigger d'ajout seul. `lifecycle` : la séquence et l'origine d'un mouvement ne changent pas
 * non plus (avant cette migration, ces colonnes n'existaient pas).
 */
function appendOnlyFunction({ lifecycle }) {
  const lifecycleGuard = lifecycle
    ? `
         OR NEW.seq IS DISTINCT FROM OLD.seq
         OR NEW.source IS DISTINCT FROM OLD.source`
    : '';
  return `
    CREATE OR REPLACE FUNCTION container_movements_append_only() RETURNS trigger AS $$
    BEGIN
      IF current_setting('sobro.allow_history_reset', true) = 'on' THEN
        RETURN COALESCE(NEW, OLD);
      END IF;

      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'L''historique des mouvements est en ajout seul : suppression interdite.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;

      IF TG_OP = 'INSERT' THEN
        IF NEW.cancelled_at IS NOT NULL OR NEW.cancelled_by IS NOT NULL OR NEW.cancel_reason IS NOT NULL THEN
          RAISE EXCEPTION 'Un mouvement est créé actif : son annulation se fait ensuite.'
            USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
      END IF;

      -- UPDATE : ce qui décrit le mouvement ne change jamais.
      IF NEW.id IS DISTINCT FROM OLD.id
         OR NEW.container_id IS DISTINCT FROM OLD.container_id
         OR NEW.movement_type IS DISTINCT FROM OLD.movement_type
         OR NEW.movement_datetime IS DISTINCT FROM OLD.movement_datetime
         OR NEW.user_id IS DISTINCT FROM OLD.user_id
         OR NEW.created_at IS DISTINCT FROM OLD.created_at${lifecycleGuard} THEN
        RAISE EXCEPTION 'L''historique des mouvements est en ajout seul : modification interdite.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;

      -- Véhicule / chauffeur : seulement retirés, et seulement s'ils n'existent plus.
      IF NEW.vehicle_id IS DISTINCT FROM OLD.vehicle_id
         AND NOT (NEW.vehicle_id IS NULL AND NOT EXISTS (SELECT 1 FROM vehicles WHERE id = OLD.vehicle_id)) THEN
        RAISE EXCEPTION 'L''historique des mouvements est en ajout seul : véhicule non modifiable.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF NEW.driver_id IS DISTINCT FROM OLD.driver_id
         AND NOT (NEW.driver_id IS NULL AND NOT EXISTS (SELECT 1 FROM drivers WHERE id = OLD.driver_id)) THEN
        RAISE EXCEPTION 'L''historique des mouvements est en ajout seul : chauffeur non modifiable.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;

      -- Une annulation est définitive : ni retirée, ni réécrite.
      IF OLD.cancelled_at IS NOT NULL
         AND (NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at
              OR NEW.cancelled_by IS DISTINCT FROM OLD.cancelled_by
              OR NEW.cancel_reason IS DISTINCT FROM OLD.cancel_reason) THEN
        RAISE EXCEPTION 'Un mouvement annulé ne peut plus être modifié.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;

      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
  `;
}

/** Lance une requête de contrôle (une ligne { count }) et arrête la migration si elle n'est pas nulle. */
async function expectNone(knex, sql, message) {
  const { rows } = await knex.raw(sql);
  const count = Number(rows?.[0]?.count ?? 0);
  if (count > 0) throw new Error(message(count));
}

exports.up = async function up(knex) {
  // 1. Contrôles avant toute écriture : une donnée incohérente arrête la migration.
  await expectNone(
    knex,
    `SELECT count(*)::int AS count, 'processed_without_in' AS check_name
       FROM containers c
      WHERE c.is_processed
        AND NOT EXISTS (SELECT 1 FROM container_movements m
                         WHERE m.container_id = c.id AND m.movement_type = 'IN' AND m.cancelled_at IS NULL)`,
    (count) => `Migration arrêtée : ${count} conteneur(s) traité(s) sans mouvement IN actif.`
  );
  await expectNone(
    knex,
    `SELECT count(*)::int AS count, 'unprocessed_with_movement' AS check_name
       FROM containers c
      WHERE NOT c.is_processed
        AND EXISTS (SELECT 1 FROM container_movements m WHERE m.container_id = c.id AND m.cancelled_at IS NULL)`,
    (count) => `Migration arrêtée : ${count} conteneur(s) non traité(s) avec un mouvement actif.`
  );
  await expectNone(
    knex,
    `SELECT count(*)::int AS count, 'movements_not_in' AS check_name FROM container_movements WHERE movement_type <> 'IN'`,
    (count) => `Migration arrêtée : ${count} mouvement(s) qui ne sont pas des IN.`
  );

  await knex.raw(LIFT_PROTECTION);

  // 2. Mouvements : séquence et origine. L'ancien index (un seul IN actif) part avant les arrivées.
  await knex.raw("ALTER TABLE container_movements ADD COLUMN seq smallint, ADD COLUMN source varchar(20) NOT NULL DEFAULT 'app'");
  await knex.raw('DROP INDEX IF EXISTS uq_container_movements_active_in');

  // Chaque ancien traitement (IN) devient la sortie, deuxième étape du cycle. Une sortie annulée et
  // la sortie qui l'a remplacée portent la même séquence : l'unicité ne vise que les actives.
  await knex.raw("UPDATE container_movements SET movement_type = 'OUT', seq = 2 WHERE movement_type = 'IN'");

  // Arrivée de chaque conteneur : sa date d'arrivée (à défaut sa création), jamais après sa première
  // sortie. Ni véhicule ni chauffeur : le transporteur de l'époque n'est pas connu.
  await knex.raw(`
    INSERT INTO container_movements (container_id, movement_type, movement_datetime, user_id, seq, source)
    SELECT c.id, 'IN',
           LEAST(COALESCE(c.arrival_datetime, c.created_at, now()), m.first_out),
           c.created_by, 1, 'migration'
      FROM containers c
      LEFT JOIN (SELECT container_id, min(movement_datetime) AS first_out
                   FROM container_movements GROUP BY container_id) m ON m.container_id = c.id
  `);
  await knex.raw('ALTER TABLE container_movements ALTER COLUMN seq SET NOT NULL');

  // 3. Conteneurs : statut et dernier mouvement. updated_at n'est pas réécrit par la reprise.
  await knex.raw(
    "ALTER TABLE containers ADD COLUMN status varchar(20) NOT NULL DEFAULT 'en_attente', " +
      "ADD COLUMN last_movement_type varchar(3) NOT NULL DEFAULT 'IN'"
  );
  await knex.raw('ALTER TABLE containers DISABLE TRIGGER trg_containers_updated_at');
  await knex.raw("UPDATE containers SET status = 'traite', last_movement_type = 'OUT' WHERE is_processed");
  await knex.raw('ALTER TABLE containers ENABLE TRIGGER trg_containers_updated_at');

  // 4. Règles en base.
  await knex.raw(`ALTER TABLE containers ADD CONSTRAINT containers_status_check CHECK (status IN (${quoted(STATUSES)}))`);
  await knex.raw("ALTER TABLE containers ADD CONSTRAINT containers_last_movement_check CHECK (last_movement_type IN ('IN', 'OUT'))");
  await knex.raw("ALTER TABLE containers ADD CONSTRAINT containers_treated_requires_out CHECK (status <> 'traite' OR last_movement_type = 'OUT')");
  await knex.raw("ALTER TABLE containers ADD CONSTRAINT containers_processed_matches_status CHECK (is_processed = (status = 'traite'))");
  await knex.raw(`ALTER TABLE container_movements ADD CONSTRAINT container_movements_source_check CHECK (source IN (${quoted(SOURCES)}))`);
  await knex.raw(
    "ALTER TABLE container_movements ADD CONSTRAINT container_movements_seq_check CHECK (seq >= 1 AND ((movement_type = 'IN') = (seq % 2 = 1)))"
  );
  // Un seul mouvement actif par étape du cycle : deux requêtes simultanées ne l'écrivent pas deux fois.
  await knex.raw('CREATE UNIQUE INDEX uq_container_movements_active_seq ON container_movements (container_id, seq) WHERE cancelled_at IS NULL');
  await knex.raw('CREATE INDEX idx_containers_status ON containers (status)');

  await knex.raw(appendOnlyFunction({ lifecycle: true }));

  // 5. Résultat vérifié : en cas d'écart, la transaction est annulée.
  await expectNone(
    knex,
    `SELECT count(*)::int AS count, 'containers_without_single_arrival' AS check_name
       FROM containers c
      WHERE (SELECT count(*) FROM container_movements m
              WHERE m.container_id = c.id AND m.seq = 1 AND m.movement_type = 'IN' AND m.cancelled_at IS NULL) <> 1`,
    (count) => `Migration annulée : ${count} conteneur(s) sans exactement une arrivée active.`
  );
  await expectNone(
    knex,
    `SELECT count(*)::int AS count, 'processed_without_out' AS check_name
       FROM containers c
      WHERE c.status = 'traite'
        AND NOT EXISTS (SELECT 1 FROM container_movements m
                         WHERE m.container_id = c.id AND m.movement_type = 'OUT' AND m.cancelled_at IS NULL)`,
    (count) => `Migration annulée : ${count} conteneur(s) traité(s) sans sortie active.`
  );
  await expectNone(
    knex,
    `SELECT count(*)::int AS count, 'unprocessed_with_out' AS check_name
       FROM containers c
      WHERE c.status <> 'traite'
        AND EXISTS (SELECT 1 FROM container_movements m
                     WHERE m.container_id = c.id AND m.movement_type = 'OUT' AND m.cancelled_at IS NULL)`,
    (count) => `Migration annulée : ${count} conteneur(s) non traité(s) avec une sortie active.`
  );
};

exports.down = async function down(knex) {
  // Un conteneur « en cours » ou revenu sur le parc après une sortie n'existe pas dans l'ancien modèle.
  await expectNone(
    knex,
    `SELECT count(*)::int AS count, 'beyond_old_model' AS check_name
       FROM containers c
      WHERE c.status = 'en_cours'
         OR EXISTS (SELECT 1 FROM container_movements m
                     WHERE m.container_id = c.id AND m.cancelled_at IS NULL AND m.seq > 2)`,
    (count) => `Rollback impossible : ${count} conteneur(s) en cours ou revenus sur le parc n'existent pas dans l'ancien modèle.`
  );

  await knex.raw(LIFT_PROTECTION);

  // Les arrivées n'existaient pas : elles disparaissent ; les sorties redeviennent des IN (traitement).
  await knex.raw("DELETE FROM container_movements WHERE movement_type = 'IN'");
  await knex.raw("UPDATE container_movements SET movement_type = 'IN' WHERE movement_type = 'OUT'");

  await knex.raw('DROP INDEX IF EXISTS uq_container_movements_active_seq');
  await knex.raw('ALTER TABLE container_movements DROP CONSTRAINT IF EXISTS container_movements_seq_check');
  await knex.raw('ALTER TABLE container_movements DROP CONSTRAINT IF EXISTS container_movements_source_check');
  await knex.raw('ALTER TABLE container_movements DROP COLUMN seq, DROP COLUMN source');
  await knex.raw(appendOnlyFunction({ lifecycle: false }));
  await knex.raw(
    "CREATE UNIQUE INDEX uq_container_movements_active_in ON container_movements (container_id) WHERE movement_type = 'IN' AND cancelled_at IS NULL"
  );

  await knex.raw('DROP INDEX IF EXISTS idx_containers_status');
  await knex.raw('ALTER TABLE containers DROP CONSTRAINT IF EXISTS containers_processed_matches_status');
  await knex.raw('ALTER TABLE containers DROP CONSTRAINT IF EXISTS containers_treated_requires_out');
  await knex.raw('ALTER TABLE containers DROP CONSTRAINT IF EXISTS containers_last_movement_check');
  await knex.raw('ALTER TABLE containers DROP CONSTRAINT IF EXISTS containers_status_check');
  await knex.raw('ALTER TABLE containers DROP COLUMN status, DROP COLUMN last_movement_type');
};
