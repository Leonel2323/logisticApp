// Nettoyage des données relevé par l'audit du 2026-11-01 (décisions de l'utilisateur du même jour).
// Sauvegarde complète faite avant (npm run backup:db). Chaque instruction porte ses gardes : sur une autre
// base (neuve, de test), aucune ligne ne correspond et la migration ne change rien.
//
// D3 : 14 sorties datées d'avril 2026, enregistrées le 9 octobre sans auteur ni chauffeur (avant la règle
//      « véhicule et chauffeur exigés »), portaient la source 'app' par défaut (migration 20261026000001).
//      Ce sont des reprises d'historique : source 'migration' (« Repris de l'ancien historique »).
//      Le mouvement 204, saisi dans l'application par un utilisateur avant cette règle, reste 'app'.
// D4 : le conteneur d'essai MSCUTEST (id 5534) et son unique arrivée sont supprimés, seulement si rien
//      d'autre ne s'y rattache. Son entrée du journal d'audit reste (journal en ajout seul).
//
// La protection « ajout seul » des mouvements est levée pour cette transaction uniquement.

const LIFT_PROTECTION = "SELECT set_config('sobro.allow_history_reset', 'on', true);";

const TEST_CONTAINER = "c.id = 5534 AND c.container_number = 'MSCUTEST'";
const UNREFERENCED = ['exit_documents', 'vehicle_missions', 'billing_file_containers', 'sales']
  .map((table) => `AND NOT EXISTS (SELECT 1 FROM ${table} r WHERE r.container_id = c.id)`)
  .join('\n  ');

exports.up = async function up(knex) {
  await knex.raw(`
    ${LIFT_PROTECTION}

    UPDATE container_movements SET source = 'migration'
     WHERE id BETWEEN 3 AND 16 AND source = 'app' AND movement_type = 'OUT' AND user_id IS NULL AND driver_id IS NULL
       AND created_at < '2026-10-10';

    DELETE FROM container_movements m USING containers c
     WHERE m.container_id = c.id AND ${TEST_CONTAINER}
       ${UNREFERENCED};

    DELETE FROM containers c
     WHERE ${TEST_CONTAINER}
       ${UNREFERENCED}
       AND NOT EXISTS (SELECT 1 FROM container_movements r WHERE r.container_id = c.id);
  `);
};

exports.down = async function down(knex) {
  await knex.raw(`
    ${LIFT_PROTECTION}

    UPDATE container_movements SET source = 'app'
     WHERE id BETWEEN 3 AND 16 AND source = 'migration' AND movement_type = 'OUT' AND user_id IS NULL AND driver_id IS NULL
       AND created_at < '2026-10-10';

    INSERT INTO containers (id, container_number, type, state, merchandise, booking_id, client_id, is_processed,
                            arrival_datetime, departure_datetime, created_at, updated_at, created_by, category,
                            consignee_client_id, status, last_movement_type)
    SELECT 5534, 'MSCUTEST', '10FT', 'VIDE', 'DIVERS', 1417, NULL, false,
           '2026-10-30T12:24:00+00:00', NULL, '2026-10-30T12:24:58.922545+00:00', '2026-10-30T12:24:58.922545+00:00',
           (SELECT id FROM users WHERE id = 4), 'standard', NULL, 'en_attente', 'IN'
     WHERE EXISTS (SELECT 1 FROM bookings WHERE id = 1417) AND NOT EXISTS (SELECT 1 FROM containers WHERE id = 5534 OR container_number = 'MSCUTEST');

    INSERT INTO container_movements (id, container_id, movement_type, movement_datetime, vehicle_id, driver_id,
                                     created_at, user_id, seq, source)
    SELECT 10526, 5534, 'IN', '2026-10-30T12:24:00+00:00', NULL, NULL,
           '2026-10-30T12:24:58.922545+00:00', (SELECT id FROM users WHERE id = 4), 1, 'app'
     WHERE EXISTS (SELECT 1 FROM containers WHERE id = 5534 AND container_number = 'MSCUTEST')
       AND NOT EXISTS (SELECT 1 FROM container_movements WHERE id = 10526);
  `);
};
