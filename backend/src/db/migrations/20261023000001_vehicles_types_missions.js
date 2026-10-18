// Véhicules (améliorations FORTRANS, lot 7).
//
// 1. Types : « tracteur + semi-remorque » (TRACTEUR_SEMI, deux immatriculations) et « camion
//    porteur » (PORTEUR, une seule, conteneurs de 20 pieds au plus). Reprise sans suppression :
//    TRACTEUR → TRACTEUR_SEMI (immatriculation de la semi-remorque à compléter), CAMION → PORTEUR.
//    REMORQUE reste admis en base comme ancien type, à rattacher à un tracteur : l'application ne
//    crée plus de remorque seule. updated_at n'est pas réécrit par la reprise (trigger suspendu).
// 2. trailer_plate_number : immatriculation de la semi-remorque, même format que plate_number,
//    réservée au type TRACTEUR_SEMI, différente de celle du tracteur, unique parmi les véhicules
//    actifs (l'unicité croisée avec plate_number est vérifiée par vehicleModel).
// 3. vehicle_missions : début et fin réels de chaque mission. Les mouvements de conteneur sont en
//    ajout seul (trigger) : la fin d'une mission ne peut pas y être inscrite. Une mission naît du
//    traitement d'un conteneur avec un véhicule ; elle se termine (ended_at) ou est annulée avec
//    le traitement (cancelled_at). Un véhicule a au plus une mission ouverte (index unique
//    partiel : deux traitements simultanés ne peuvent pas en ouvrir deux).
//    Reprise de l'historique : chaque mouvement avec véhicule devient une mission terminée à sa
//    date (les véhicules concernés sont tous « disponible » : statuts cohérents).
// RLS activée sans politique sur la nouvelle table : seul le backend y accède.
// Valeurs figées ici volontairement (src/constants/vehicles.js est vérifié par test).

const TYPES = ['TRACTEUR_SEMI', 'PORTEUR', 'REMORQUE'];
const PREVIOUS_TYPES = ['TRACTEUR', 'REMORQUE', 'CAMION'];
const MAPPING = { TRACTEUR: 'TRACTEUR_SEMI', CAMION: 'PORTEUR' };
const PLATE_FORMAT = '^[A-Z0-9]{4,50}$';

const sqlList = (values) => values.map((value) => `'${value}'`).join(', ');
const caseOf = (mapping) =>
  `CASE type ${Object.entries(mapping)
    .map(([from, to]) => `WHEN '${from}' THEN '${to}'`)
    .join(' ')} ELSE type END`;

exports.up = async function up(knex) {
  await knex.schema.raw(`
    ALTER TABLE vehicles DROP CONSTRAINT vehicles_type_check;
    ALTER TABLE vehicles DISABLE TRIGGER trg_vehicles_updated_at;
    UPDATE vehicles SET type = ${caseOf(MAPPING)} WHERE type IN (${sqlList(Object.keys(MAPPING))});
    ALTER TABLE vehicles ENABLE TRIGGER trg_vehicles_updated_at;
    ALTER TABLE vehicles ADD CONSTRAINT vehicles_type_check CHECK (type IN (${sqlList(TYPES)}));

    ALTER TABLE vehicles ADD COLUMN trailer_plate_number varchar(50);
    ALTER TABLE vehicles ADD CONSTRAINT vehicles_trailer_plate_format_check
      CHECK (trailer_plate_number IS NULL OR trailer_plate_number ~ '${PLATE_FORMAT}');
    ALTER TABLE vehicles ADD CONSTRAINT vehicles_trailer_plate_type_check
      CHECK (trailer_plate_number IS NULL OR type = 'TRACTEUR_SEMI');
    ALTER TABLE vehicles ADD CONSTRAINT vehicles_trailer_plate_distinct_check
      CHECK (trailer_plate_number IS NULL OR trailer_plate_number <> plate_number);
    CREATE UNIQUE INDEX vehicles_trailer_plate_active_unique
      ON vehicles(trailer_plate_number) WHERE trailer_plate_number IS NOT NULL AND deleted_at IS NULL;

    CREATE TABLE vehicle_missions (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      vehicle_id integer NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
      container_id integer NOT NULL REFERENCES containers(id) ON DELETE RESTRICT,
      movement_id integer UNIQUE REFERENCES container_movements(id) ON DELETE RESTRICT,
      driver_id integer REFERENCES drivers(id) ON DELETE RESTRICT,
      started_at timestamptz NOT NULL,
      ended_at timestamptz,
      ended_by integer REFERENCES users(id) ON DELETE RESTRICT,
      cancelled_at timestamptz,
      created_by integer REFERENCES users(id) ON DELETE RESTRICT,
      created_at timestamptz NOT NULL DEFAULT now(),
      -- Une mission terminée puis annulée (traitement du conteneur annulé) garde ses deux dates :
      -- l'annulation prime à l'affichage.
      CONSTRAINT vehicle_missions_end_after_start_check CHECK (ended_at IS NULL OR ended_at >= started_at)
    );
    CREATE UNIQUE INDEX vehicle_missions_one_open_per_vehicle
      ON vehicle_missions(vehicle_id) WHERE ended_at IS NULL AND cancelled_at IS NULL;
    CREATE INDEX idx_vehicle_missions_vehicle_started ON vehicle_missions(vehicle_id, started_at DESC, id DESC);
    CREATE INDEX idx_vehicle_missions_container ON vehicle_missions(container_id);
    CREATE INDEX idx_vehicle_missions_driver ON vehicle_missions(driver_id) WHERE driver_id IS NOT NULL;
    ALTER TABLE vehicle_missions ENABLE ROW LEVEL SECURITY;

    INSERT INTO vehicle_missions (vehicle_id, container_id, movement_id, driver_id, started_at, ended_at, cancelled_at, created_by, created_at)
    SELECT m.vehicle_id, m.container_id, m.id, m.driver_id, m.movement_datetime, m.movement_datetime,
           m.cancelled_at, m.user_id, m.movement_datetime
      FROM container_movements m
     WHERE m.vehicle_id IS NOT NULL
     ORDER BY m.movement_datetime, m.id;
  `);
};

exports.down = async function down(knex) {
  // Retour aux anciens types : l'immatriculation de semi-remorque et les missions (dates de fin)
  // ne peuvent pas être représentées avant ce lot ; les mouvements, eux, restent intacts.
  const reverse = { TRACTEUR_SEMI: 'TRACTEUR', PORTEUR: 'CAMION' };
  await knex.schema.raw(`
    DROP TABLE IF EXISTS vehicle_missions;
    DROP INDEX IF EXISTS vehicles_trailer_plate_active_unique;
    ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS vehicles_trailer_plate_distinct_check;
    ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS vehicles_trailer_plate_type_check;
    ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS vehicles_trailer_plate_format_check;
    ALTER TABLE vehicles DROP COLUMN IF EXISTS trailer_plate_number;
    ALTER TABLE vehicles DROP CONSTRAINT vehicles_type_check;
    ALTER TABLE vehicles DISABLE TRIGGER trg_vehicles_updated_at;
    UPDATE vehicles SET type = ${caseOf(reverse)} WHERE type IN (${sqlList(Object.keys(reverse))});
    ALTER TABLE vehicles ENABLE TRIGGER trg_vehicles_updated_at;
    ALTER TABLE vehicles ADD CONSTRAINT vehicles_type_check CHECK (type IN (${sqlList(PREVIOUS_TYPES)}));
  `);
};
