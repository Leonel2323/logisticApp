// Véhicules (module premium, jour 14) :
// - fiche complète : marque, modèle, année de mise en circulation, kilométrage ;
// - suppression logique (deleted_at) : l'historique des missions garde la plaque du véhicule ;
// - status obligatoire (« disponible » par défaut ; aucune ligne NULL à la création de la migration) ;
// - plaque au format stocké par l'application : 4 à 50 majuscules et chiffres ;
// - unicité parmi les véhicules actifs : une plaque supprimée peut être réutilisée ;
// - un chauffeur conduit un seul véhicule actif, garanti même en cas d'affectations simultanées ;
// - recherche ILIKE '%…%' sur plaque, marque et modèle → index trigram (GIN).
// Valeurs figées ici volontairement : une migration ne doit pas changer si les constantes
// évoluent (src/constants/vehicles.js et src/utils/plateNumber.js sont vérifiés par test).

const PLATE_FORMAT = '^[A-Z0-9]{4,50}$';
const YEAR_MIN = 1950;
const YEAR_MAX = 2100;

exports.up = async function up(knex) {
  // Garde-fous : un message clair plutôt qu'une contrainte qui échoue à mi-chemin.
  const { rows } = await knex.raw(`
    SELECT count(*) FILTER (WHERE status IS NULL) AS without_status,
           count(*) FILTER (WHERE plate_number !~ '${PLATE_FORMAT}') AS bad_plates,
           (SELECT count(*) FROM (
              SELECT driver_id FROM vehicles WHERE driver_id IS NOT NULL GROUP BY driver_id HAVING count(*) > 1
            ) shared) AS shared_drivers
      FROM vehicles
  `);
  const { without_status: withoutStatus, bad_plates: badPlates, shared_drivers: sharedDrivers } = rows[0];
  const problems = [
    Number(withoutStatus) > 0 && `${withoutStatus} véhicule(s) sans statut`,
    Number(badPlates) > 0 && `${badPlates} plaque(s) hors format (4 à 50 majuscules et chiffres)`,
    Number(sharedDrivers) > 0 && `${sharedDrivers} chauffeur(s) affecté(s) à plusieurs véhicules`,
  ].filter(Boolean);
  if (problems.length > 0) {
    throw new Error(`Migration impossible : ${problems.join(', ')}. Corrigez ces lignes puis relancez.`);
  }

  await knex.schema.raw(`
    ALTER TABLE vehicles ADD COLUMN brand varchar(100);
    ALTER TABLE vehicles ADD COLUMN model varchar(100);
    ALTER TABLE vehicles ADD COLUMN year smallint;
    ALTER TABLE vehicles ADD COLUMN mileage integer;
    ALTER TABLE vehicles ADD COLUMN deleted_at timestamptz;

    ALTER TABLE vehicles ADD CONSTRAINT vehicles_year_check
      CHECK (year IS NULL OR year BETWEEN ${YEAR_MIN} AND ${YEAR_MAX});
    ALTER TABLE vehicles ADD CONSTRAINT vehicles_mileage_check
      CHECK (mileage IS NULL OR mileage >= 0);
    ALTER TABLE vehicles ADD CONSTRAINT vehicles_plate_format_check
      CHECK (plate_number ~ '${PLATE_FORMAT}');

    ALTER TABLE vehicles ALTER COLUMN status SET NOT NULL;

    ALTER TABLE vehicles DROP CONSTRAINT vehicles_plate_number_unique;
    CREATE UNIQUE INDEX vehicles_plate_number_active_unique
      ON vehicles(plate_number) WHERE deleted_at IS NULL;
    CREATE UNIQUE INDEX vehicles_driver_active_unique
      ON vehicles(driver_id) WHERE driver_id IS NOT NULL AND deleted_at IS NULL;

    CREATE INDEX idx_vehicles_plate_trgm ON vehicles USING gin (plate_number extensions.gin_trgm_ops);
    CREATE INDEX idx_vehicles_brand_trgm ON vehicles USING gin (brand extensions.gin_trgm_ops);
    CREATE INDEX idx_vehicles_model_trgm ON vehicles USING gin (model extensions.gin_trgm_ops);
  `);
};

exports.down = async function down(knex) {
  // Revenir en arrière perdrait des données : on refuse plutôt que d'effacer en silence.
  const { rows } = await knex.raw(`
    SELECT count(*) FILTER (WHERE deleted_at IS NOT NULL) AS deleted,
           count(*) FILTER (WHERE brand IS NOT NULL OR model IS NOT NULL
                              OR year IS NOT NULL OR mileage IS NOT NULL) AS detailed
      FROM vehicles
  `);
  const { deleted, detailed } = rows[0];
  if (Number(deleted) > 0 || Number(detailed) > 0) {
    throw new Error(
      `Rollback impossible : ${deleted} véhicule(s) supprimé(s) réapparaîtraient et ` +
        `${detailed} fiche(s) perdraient marque, modèle, année ou kilométrage.`
    );
  }

  await knex.schema.raw(`
    DROP INDEX IF EXISTS idx_vehicles_model_trgm;
    DROP INDEX IF EXISTS idx_vehicles_brand_trgm;
    DROP INDEX IF EXISTS idx_vehicles_plate_trgm;

    DROP INDEX IF EXISTS vehicles_driver_active_unique;
    DROP INDEX IF EXISTS vehicles_plate_number_active_unique;
    ALTER TABLE vehicles ADD CONSTRAINT vehicles_plate_number_unique UNIQUE (plate_number);

    ALTER TABLE vehicles ALTER COLUMN status DROP NOT NULL;

    ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS vehicles_plate_format_check;
    ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS vehicles_mileage_check;
    ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS vehicles_year_check;

    ALTER TABLE vehicles DROP COLUMN deleted_at;
    ALTER TABLE vehicles DROP COLUMN mileage;
    ALTER TABLE vehicles DROP COLUMN year;
    ALTER TABLE vehicles DROP COLUMN model;
    ALTER TABLE vehicles DROP COLUMN brand;
  `);
};
