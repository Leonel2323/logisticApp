// Conteneurs (reprise du module, phase 2) :
// - type 40HC (High Cube) ajouté à containers_type_check ;
// - containers.category : standard par défaut, valeurs contrôlées en base ;
// - booking_id et is_processed obligatoires (aucune ligne NULL à la création de la migration) ;
// - container_number au format stocké par l'application : 4 à 50 majuscules et chiffres ;
// - index des nouveaux filtres : category (égalité) et search (ILIKE '%…%' → trigram, GIN),
//   y compris bookings.booking_number, cherché par la liste des conteneurs.
// Valeurs figées ici volontairement : une migration ne doit pas changer si les constantes
// évoluent (src/constants/containers.js doit rester aligné, un test le vérifie).

const TYPES = ['40HC', '40FT', '20FT', '10FT'];
const CATEGORIES = ['standard', 'reefer', 'open_top', 'flat_rack', 'conteneur_citerne'];
const PREVIOUS_TYPES = ['40FT', '20FT', '10FT'];

const sqlList = (values) => values.map((value) => `'${value}'`).join(', ');

exports.up = async function up(knex) {
  // Garde-fous : un message clair plutôt qu'une contrainte qui échoue à mi-chemin
  // (la transaction de la migration annulerait de toute façon tout le lot).
  const { rows } = await knex.raw(`
    SELECT count(*) FILTER (WHERE booking_id IS NULL) AS without_booking,
           count(*) FILTER (WHERE is_processed IS NULL) AS unknown_processed,
           count(*) FILTER (WHERE container_number !~ '^[A-Z0-9]{4,50}$') AS bad_numbers
      FROM containers
  `);
  const { without_booking: withoutBooking, unknown_processed: unknownProcessed, bad_numbers: badNumbers } = rows[0];
  const problems = [
    Number(withoutBooking) > 0 && `${withoutBooking} conteneur(s) sans booking`,
    Number(unknownProcessed) > 0 && `${unknownProcessed} conteneur(s) sans statut de traitement`,
    Number(badNumbers) > 0 && `${badNumbers} numéro(s) de conteneur hors format (4 à 50 majuscules et chiffres)`,
  ].filter(Boolean);
  if (problems.length > 0) {
    throw new Error(`Migration impossible : ${problems.join(', ')}. Corrigez ces lignes puis relancez.`);
  }

  await knex.schema.raw(`
    ALTER TABLE containers ADD COLUMN category varchar(20) NOT NULL DEFAULT 'standard';
    ALTER TABLE containers ADD CONSTRAINT containers_category_check
      CHECK (category IN (${sqlList(CATEGORIES)}));

    ALTER TABLE containers DROP CONSTRAINT containers_type_check;
    ALTER TABLE containers ADD CONSTRAINT containers_type_check
      CHECK (type IN (${sqlList(TYPES)}));

    ALTER TABLE containers ALTER COLUMN booking_id SET NOT NULL;
    ALTER TABLE containers ALTER COLUMN is_processed SET NOT NULL;

    ALTER TABLE containers ADD CONSTRAINT containers_number_format_check
      CHECK (container_number ~ '^[A-Z0-9]{4,50}$');

    CREATE INDEX idx_containers_category ON containers(category);
    CREATE INDEX idx_containers_number_trgm ON containers USING gin (container_number extensions.gin_trgm_ops);
    CREATE INDEX idx_containers_merchandise_trgm ON containers USING gin (merchandise extensions.gin_trgm_ops);
    CREATE INDEX idx_bookings_number_trgm ON bookings USING gin (booking_number extensions.gin_trgm_ops);
  `);
};

exports.down = async function down(knex) {
  // Revenir en arrière perdrait des données : on refuse plutôt que d'effacer en silence.
  const { rows } = await knex.raw(`
    SELECT count(*) FILTER (WHERE type NOT IN (${sqlList(PREVIOUS_TYPES)})) AS new_types,
           count(*) FILTER (WHERE category <> 'standard') AS categorized
      FROM containers
  `);
  const { new_types: newTypes, categorized } = rows[0];
  if (Number(newTypes) > 0 || Number(categorized) > 0) {
    throw new Error(
      `Rollback impossible : ${newTypes} conteneur(s) 40HC et ${categorized} conteneur(s) catégorisé(s) seraient perdus.`
    );
  }

  await knex.schema.raw(`
    DROP INDEX IF EXISTS idx_bookings_number_trgm;
    DROP INDEX IF EXISTS idx_containers_merchandise_trgm;
    DROP INDEX IF EXISTS idx_containers_number_trgm;
    DROP INDEX IF EXISTS idx_containers_category;

    ALTER TABLE containers DROP CONSTRAINT IF EXISTS containers_number_format_check;
    ALTER TABLE containers ALTER COLUMN is_processed DROP NOT NULL;
    ALTER TABLE containers ALTER COLUMN booking_id DROP NOT NULL;

    ALTER TABLE containers DROP CONSTRAINT containers_type_check;
    ALTER TABLE containers ADD CONSTRAINT containers_type_check
      CHECK (type IN (${sqlList(PREVIOUS_TYPES)}));

    ALTER TABLE containers DROP CONSTRAINT IF EXISTS containers_category_check;
    ALTER TABLE containers DROP COLUMN category;
  `);
};
