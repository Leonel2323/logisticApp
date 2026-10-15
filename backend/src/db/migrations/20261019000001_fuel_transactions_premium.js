// Carburant (module premium, jour 16) :
// - véhicule et kilométrage obligatoires : sans eux, ni coût au kilomètre ni consommation ;
// - quantité plafonnée à 1000 L par transaction, kilométrage positif ou nul ;
// - suppression logique (deleted_at) : une transaction financière ne disparaît jamais ;
// - auteur de la saisie (created_by) et date de dernière modification (updated_at) ;
// - un véhicule ayant du carburant ne peut plus être effacé physiquement (RESTRICT) :
//   les véhicules sont supprimés logiquement, la référence reste valide ;
// - index de l'historique d'un véhicule (ordre chronologique du compteur), des périodes
//   et de la recherche ILIKE '%…%' sur la station (trigram).
// Valeurs figées ici volontairement : une migration ne doit pas changer si les constantes
// évoluent (src/constants/fuel.js est vérifié par test).

const MAX_LITERS = 1000;

exports.up = async function up(knex) {
  // Garde-fous : un message clair plutôt qu'une contrainte qui échoue à mi-chemin.
  const { rows } = await knex.raw(`
    SELECT count(*) FILTER (WHERE vehicle_id IS NULL) AS without_vehicle,
           count(*) FILTER (WHERE mileage IS NULL) AS without_mileage,
           count(*) FILTER (WHERE mileage < 0) AS negative_mileage,
           count(*) FILTER (WHERE quantity_liters > ${MAX_LITERS}) AS over_max
      FROM fuel_transactions
  `);
  const {
    without_vehicle: withoutVehicle,
    without_mileage: withoutMileage,
    negative_mileage: negativeMileage,
    over_max: overMax,
  } = rows[0];
  const problems = [
    Number(withoutVehicle) > 0 && `${withoutVehicle} transaction(s) sans véhicule`,
    Number(withoutMileage) > 0 && `${withoutMileage} transaction(s) sans kilométrage`,
    Number(negativeMileage) > 0 && `${negativeMileage} transaction(s) au kilométrage négatif`,
    Number(overMax) > 0 && `${overMax} transaction(s) de plus de ${MAX_LITERS} litres`,
  ].filter(Boolean);
  if (problems.length > 0) {
    throw new Error(`Migration impossible : ${problems.join(', ')}. Corrigez ces lignes puis relancez.`);
  }

  await knex.schema.raw(`
    ALTER TABLE fuel_transactions ALTER COLUMN vehicle_id SET NOT NULL;
    ALTER TABLE fuel_transactions ALTER COLUMN mileage SET NOT NULL;

    ALTER TABLE fuel_transactions ADD COLUMN created_by integer;
    ALTER TABLE fuel_transactions ADD COLUMN updated_at timestamptz DEFAULT now();
    ALTER TABLE fuel_transactions ADD COLUMN deleted_at timestamptz;

    ALTER TABLE fuel_transactions ADD CONSTRAINT fuel_transactions_quantity_max_check
      CHECK (quantity_liters <= ${MAX_LITERS});
    ALTER TABLE fuel_transactions ADD CONSTRAINT fuel_transactions_mileage_check
      CHECK (mileage >= 0);

    ALTER TABLE fuel_transactions ADD CONSTRAINT fuel_transactions_created_by_foreign
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT;
    ALTER TABLE fuel_transactions DROP CONSTRAINT fuel_transactions_vehicle_id_foreign;
    ALTER TABLE fuel_transactions ADD CONSTRAINT fuel_transactions_vehicle_id_foreign
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE RESTRICT;

    CREATE TRIGGER trg_fuel_transactions_updated_at
      BEFORE UPDATE ON fuel_transactions
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    CREATE INDEX idx_fuel_vehicle_history
      ON fuel_transactions(vehicle_id, transaction_date, mileage, id) WHERE deleted_at IS NULL;
    CREATE INDEX idx_fuel_transaction_date
      ON fuel_transactions(transaction_date) WHERE deleted_at IS NULL;
    CREATE INDEX idx_fuel_created_by ON fuel_transactions(created_by);
    CREATE INDEX idx_fuel_station_trgm ON fuel_transactions USING gin (station extensions.gin_trgm_ops);
  `);
};

exports.down = async function down(knex) {
  // Revenir en arrière perdrait des données : on refuse plutôt que d'effacer en silence.
  const { rows } = await knex.raw(`
    SELECT count(*) FILTER (WHERE deleted_at IS NOT NULL) AS deleted,
           count(*) FILTER (WHERE created_by IS NOT NULL) AS authored
      FROM fuel_transactions
  `);
  const { deleted, authored } = rows[0];
  if (Number(deleted) > 0 || Number(authored) > 0) {
    throw new Error(
      `Rollback impossible : ${deleted} transaction(s) supprimée(s) réapparaîtraient et ` +
        `${authored} transaction(s) perdraient leur auteur.`
    );
  }

  await knex.schema.raw(`
    DROP INDEX IF EXISTS idx_fuel_station_trgm;
    DROP INDEX IF EXISTS idx_fuel_created_by;
    DROP INDEX IF EXISTS idx_fuel_transaction_date;
    DROP INDEX IF EXISTS idx_fuel_vehicle_history;

    DROP TRIGGER IF EXISTS trg_fuel_transactions_updated_at ON fuel_transactions;

    ALTER TABLE fuel_transactions DROP CONSTRAINT fuel_transactions_vehicle_id_foreign;
    ALTER TABLE fuel_transactions ADD CONSTRAINT fuel_transactions_vehicle_id_foreign
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL;
    ALTER TABLE fuel_transactions DROP CONSTRAINT IF EXISTS fuel_transactions_created_by_foreign;

    ALTER TABLE fuel_transactions DROP CONSTRAINT IF EXISTS fuel_transactions_mileage_check;
    ALTER TABLE fuel_transactions DROP CONSTRAINT IF EXISTS fuel_transactions_quantity_max_check;

    ALTER TABLE fuel_transactions DROP COLUMN deleted_at;
    ALTER TABLE fuel_transactions DROP COLUMN updated_at;
    ALTER TABLE fuel_transactions DROP COLUMN created_by;

    ALTER TABLE fuel_transactions ALTER COLUMN mileage DROP NOT NULL;
    ALTER TABLE fuel_transactions ALTER COLUMN vehicle_id DROP NOT NULL;
  `);
};
