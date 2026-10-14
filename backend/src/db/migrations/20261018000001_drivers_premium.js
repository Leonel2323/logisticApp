// Chauffeurs (module premium, jour 15) :
// - statut (« actif » par défaut, « inactif » : ne reçoit plus de véhicule) ;
// - suppression logique (deleted_at) : l'historique des missions garde le nom du chauffeur ;
// - catégorie de permis A à E, numéro au format stocké par l'application ;
// - unicité du numéro de permis parmi les chauffeurs non supprimés ;
// - recherche ILIKE '%…%' sur nom, prénom et permis → index trigram (GIN).
// Valeurs figées ici volontairement : une migration ne doit pas changer si les constantes
// évoluent (src/constants/drivers.js est vérifié par test).

const PERMIT_FORMAT = '^[A-Z0-9][A-Z0-9/-]{2,49}$';

exports.up = async function up(knex) {
  // Garde-fous : un message clair plutôt qu'une contrainte qui échoue à mi-chemin.
  const { rows } = await knex.raw(`
    SELECT count(*) FILTER (WHERE permit_number IS NOT NULL AND permit_number !~ '${PERMIT_FORMAT}') AS bad_permits,
           count(*) FILTER (WHERE permit_category IS NOT NULL AND permit_category NOT IN ('A', 'B', 'C', 'D', 'E')) AS bad_categories,
           (SELECT count(*) FROM (
              SELECT permit_number FROM drivers WHERE permit_number IS NOT NULL GROUP BY permit_number HAVING count(*) > 1
            ) duplicated) AS duplicated_permits
      FROM drivers
  `);
  const { bad_permits: badPermits, bad_categories: badCategories, duplicated_permits: duplicated } = rows[0];
  const problems = [
    Number(badPermits) > 0 && `${badPermits} numéro(s) de permis hors format (3 à 50 majuscules, chiffres, « / » ou « - »)`,
    Number(badCategories) > 0 && `${badCategories} catégorie(s) de permis hors A, B, C, D, E`,
    Number(duplicated) > 0 && `${duplicated} numéro(s) de permis utilisé(s) par plusieurs chauffeurs`,
  ].filter(Boolean);
  if (problems.length > 0) {
    throw new Error(`Migration impossible : ${problems.join(', ')}. Corrigez ces lignes puis relancez.`);
  }

  await knex.schema.raw(`
    ALTER TABLE drivers ADD COLUMN status varchar(20) NOT NULL DEFAULT 'actif';
    ALTER TABLE drivers ADD COLUMN deleted_at timestamptz;

    ALTER TABLE drivers ADD CONSTRAINT drivers_status_check
      CHECK (status IN ('actif', 'inactif'));
    ALTER TABLE drivers ADD CONSTRAINT drivers_permit_category_check
      CHECK (permit_category IS NULL OR permit_category IN ('A', 'B', 'C', 'D', 'E'));
    ALTER TABLE drivers ADD CONSTRAINT drivers_permit_number_format_check
      CHECK (permit_number IS NULL OR permit_number ~ '${PERMIT_FORMAT}');

    CREATE UNIQUE INDEX drivers_permit_number_active_unique
      ON drivers(permit_number) WHERE permit_number IS NOT NULL AND deleted_at IS NULL;

    CREATE INDEX idx_drivers_first_name_trgm ON drivers USING gin (first_name extensions.gin_trgm_ops);
    CREATE INDEX idx_drivers_last_name_trgm ON drivers USING gin (last_name extensions.gin_trgm_ops);
    CREATE INDEX idx_drivers_permit_number_trgm ON drivers USING gin (permit_number extensions.gin_trgm_ops);
  `);
};

exports.down = async function down(knex) {
  // Revenir en arrière perdrait des données : on refuse plutôt que d'effacer en silence.
  const { rows } = await knex.raw(`
    SELECT count(*) FILTER (WHERE deleted_at IS NOT NULL) AS deleted,
           count(*) FILTER (WHERE status <> 'actif') AS inactive
      FROM drivers
  `);
  const { deleted, inactive } = rows[0];
  if (Number(deleted) > 0 || Number(inactive) > 0) {
    throw new Error(
      `Rollback impossible : ${deleted} chauffeur(s) supprimé(s) réapparaîtraient et ` +
        `${inactive} chauffeur(s) inactif(s) perdraient leur statut.`
    );
  }

  await knex.schema.raw(`
    DROP INDEX IF EXISTS idx_drivers_permit_number_trgm;
    DROP INDEX IF EXISTS idx_drivers_last_name_trgm;
    DROP INDEX IF EXISTS idx_drivers_first_name_trgm;
    DROP INDEX IF EXISTS drivers_permit_number_active_unique;

    ALTER TABLE drivers DROP CONSTRAINT IF EXISTS drivers_permit_number_format_check;
    ALTER TABLE drivers DROP CONSTRAINT IF EXISTS drivers_permit_category_check;
    ALTER TABLE drivers DROP CONSTRAINT IF EXISTS drivers_status_check;

    ALTER TABLE drivers DROP COLUMN deleted_at;
    ALTER TABLE drivers DROP COLUMN status;
  `);
};
