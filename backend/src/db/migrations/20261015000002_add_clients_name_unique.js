// Nom de client unique sans tenir compte de la casse (« Sobro » = « SOBRO »).
// clientModel le vérifie avant d'écrire ; l'index ferme la fenêtre entre ce
// contrôle et l'INSERT (deux créations simultanées → 23505 → 409).
// Il sert aussi la recherche lower(name) = lower(?) du modèle.
exports.up = async function (knex) {
  await knex.schema.raw('CREATE UNIQUE INDEX clients_name_lower_unique ON clients (lower(name));');
};

exports.down = async function (knex) {
  await knex.schema.raw('DROP INDEX IF EXISTS clients_name_lower_unique;');
};
