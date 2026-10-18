// Clients (améliorations FORTRANS, lot 6) : quatre catégories métier remplacent les anciens types.
// - intermediaire : organise le transport pour le compte de tiers ;
// - imp_exp       : importateur / exportateur (volumes importants) ;
// - hinterland    : spécificités douanières ou opérationnelles particulières ;
// - particulier   : client individuel.
// Reprise des clients existants, sans en supprimer aucun ni toucher à leurs relations :
// client → imp_exp, fournisseur → intermediaire, salarie → particulier. La date de dernière
// modification (updated_at) n'est pas réécrite par la reprise : le trigger est suspendu le temps
// de la mise à jour.
// Valeurs figées ici volontairement (src/constants/clientTypes.js est vérifié par test).

const CATEGORIES = ['intermediaire', 'imp_exp', 'hinterland', 'particulier'];
const PREVIOUS_TYPES = ['client', 'fournisseur', 'salarie'];
const MAPPING = { client: 'imp_exp', fournisseur: 'intermediaire', salarie: 'particulier' };

const sqlList = (values) => values.map((value) => `'${value}'`).join(', ');
const caseOf = (mapping) =>
  `CASE type ${Object.entries(mapping)
    .map(([from, to]) => `WHEN '${from}' THEN '${to}'`)
    .join(' ')} ELSE type END`;

exports.up = async function up(knex) {
  await knex.schema.raw(`
    ALTER TABLE clients DROP CONSTRAINT clients_type_check;
    ALTER TABLE clients DISABLE TRIGGER trg_clients_updated_at;
    UPDATE clients SET type = ${caseOf(MAPPING)} WHERE type IN (${sqlList(PREVIOUS_TYPES)});
    ALTER TABLE clients ENABLE TRIGGER trg_clients_updated_at;
    ALTER TABLE clients ADD CONSTRAINT clients_type_check
      CHECK (type IS NULL OR type IN (${sqlList(CATEGORIES)}));
  `);
};

exports.down = async function down(knex) {
  // Retour aux anciens types ; « hinterland », qui n'avait pas d'équivalent, redevient « client ».
  const reverse = { imp_exp: 'client', hinterland: 'client', intermediaire: 'fournisseur', particulier: 'salarie' };
  await knex.schema.raw(`
    ALTER TABLE clients DROP CONSTRAINT clients_type_check;
    ALTER TABLE clients DISABLE TRIGGER trg_clients_updated_at;
    UPDATE clients SET type = ${caseOf(reverse)} WHERE type IN (${sqlList(CATEGORIES)});
    ALTER TABLE clients ENABLE TRIGGER trg_clients_updated_at;
    ALTER TABLE clients ADD CONSTRAINT clients_type_check
      CHECK (type IS NULL OR type IN (${sqlList(PREVIOUS_TYPES)}));
  `);
};
