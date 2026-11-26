// L'entreprise s'appelle FORTRANS SARL, et non SOBRO SARL (décision de l'utilisateur, 2026-11-01).
// Sauvegarde complète faite avant (npm run backup:db).
// - Identité légale : les Paramètres sont en ajout seul. Une nouvelle version de l'identité d'exemple, au nom de
//   FORTRANS SARL, prend effet aujourd'hui (Douala) ; elle reste « d'exemple » (NIU, RCCM, banque à saisir par
//   l'admin). Rien n'est fait si l'admin a déjà saisi une vraie identité.
// - Catalogue : « Frais de dossier SOBRO » devient « Frais de dossier FORTRANS », seulement s'il n'a jamais servi
//   (verrouillé sinon). label_key suit la règle de textKey (valeur figée ici, vérifiée par le test).
// - Les spécimens déjà émis gardent leur contenu figé (sans valeur, ajout seul).

const TODAY_IN_DOUALA = "(now() AT TIME ZONE 'Africa/Douala')::date";

/** Nouvelle version de l'identité d'exemple, si la version en vigueur est l'exemple au nom `from`. */
function renameExampleIdentity(from, to) {
  return `
    INSERT INTO app_settings (key, value, effective_from, created_by)
    SELECT 'legal_identity',
           jsonb_set(jsonb_set(value, '{company_name}', '"${to.name}"'), '{email}', '"${to.email}"'),
           ${TODAY_IN_DOUALA}, NULL
      FROM (SELECT value FROM app_settings
             WHERE key = 'legal_identity' AND effective_from <= ${TODAY_IN_DOUALA}
             ORDER BY effective_from DESC, id DESC LIMIT 1) current_identity
     WHERE value->>'company_name' = '${from.name}' AND (value->>'is_example')::boolean IS TRUE;
  `;
}

const renameItem = (from, to) => `
  UPDATE billing_items SET code = '${to.code}', label = '${to.label}', label_key = '${to.key}'
   WHERE code = '${from.code}' AND locked_at IS NULL;
`;

const SOBRO = { name: 'SOBRO SARL', email: 'facturation@sobro.cm' };
const FORTRANS = { name: 'FORTRANS SARL', email: 'facturation@fortrans.cm' };
const ITEM_SOBRO = { code: 'FRAIS_DOSSIER_SOBRO', label: 'Frais de dossier SOBRO', key: 'frais de dossier sobro' };
const ITEM_FORTRANS = { code: 'FRAIS_DOSSIER_FORTRANS', label: 'Frais de dossier FORTRANS', key: 'frais de dossier fortrans' };

exports.up = async function up(knex) {
  await knex.raw(renameExampleIdentity(SOBRO, FORTRANS));
  await knex.raw(renameItem(ITEM_SOBRO, ITEM_FORTRANS));
};

exports.down = async function down(knex) {
  await knex.raw(renameItem(ITEM_FORTRANS, ITEM_SOBRO));
  await knex.raw(renameExampleIdentity(FORTRANS, SOBRO));
};
