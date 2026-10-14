// Historique des conteneurs en ajout seul (reprise du module, phase 3), même en SQL direct :
// - INSERT : un mouvement naît actif (aucun champ d'annulation renseigné) ;
// - UPDATE : seules deux écritures sont permises, tout le reste est refusé :
//     1. l'annulation d'un mouvement actif (cancelled_at / cancelled_by / cancel_reason,
//        complets grâce à container_movements_cancel_check) — une annulation est définitive ;
//     2. vehicle_id ou driver_id remis à NULL quand le véhicule ou le chauffeur a été supprimé
//        (ON DELETE SET NULL des clés étrangères) ;
// - DELETE et TRUNCATE : refusés.
// Seule exception : la remise à zéro des données de démo (seed 01_demo_data), qui le déclare
// dans sa propre transaction : SELECT set_config('sobro.allow_history_reset', 'on', true).

exports.up = async function up(knex) {
  await knex.schema.raw(`
    CREATE FUNCTION container_movements_append_only() RETURNS trigger AS $$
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
         OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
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

    CREATE FUNCTION container_movements_no_truncate() RETURNS trigger AS $$
    BEGIN
      IF current_setting('sobro.allow_history_reset', true) = 'on' THEN
        RETURN NULL;
      END IF;
      RAISE EXCEPTION 'L''historique des mouvements est en ajout seul : TRUNCATE interdit.'
        USING ERRCODE = 'insufficient_privilege';
    END;
    $$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_container_movements_append_only
      BEFORE INSERT OR UPDATE OR DELETE ON container_movements
      FOR EACH ROW EXECUTE FUNCTION container_movements_append_only();

    CREATE TRIGGER trg_container_movements_no_truncate
      BEFORE TRUNCATE ON container_movements
      FOR EACH STATEMENT EXECUTE FUNCTION container_movements_no_truncate();
  `);
};

// Retirer la protection ne touche à aucune donnée.
exports.down = async function down(knex) {
  await knex.schema.raw(`
    DROP TRIGGER IF EXISTS trg_container_movements_no_truncate ON container_movements;
    DROP TRIGGER IF EXISTS trg_container_movements_append_only ON container_movements;
    DROP FUNCTION IF EXISTS container_movements_no_truncate();
    DROP FUNCTION IF EXISTS container_movements_append_only();
  `);
};
