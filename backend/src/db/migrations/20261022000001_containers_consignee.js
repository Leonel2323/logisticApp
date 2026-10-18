// Conteneurs (améliorations FORTRANS, lot 5) : client destinataire, à qui la marchandise est
// destinée, distinct de l'expéditeur (containers.client_id, inchangé : par défaut le client du
// booking). Facultatif : les conteneurs existants et l'import Excel n'en ont pas.
// - même règle que client_id : un client destinataire d'un conteneur ne peut pas être supprimé
//   (RESTRICT ; clientModel le dit avant, avec un message précis) ;
// - index de la clé étrangère (suppression d'un client, conteneurs d'un destinataire).
// Aucune donnée existante modifiée.

exports.up = async function up(knex) {
  await knex.schema.raw(`
    ALTER TABLE containers ADD COLUMN consignee_client_id integer;
    ALTER TABLE containers ADD CONSTRAINT containers_consignee_client_id_foreign
      FOREIGN KEY (consignee_client_id) REFERENCES clients(id) ON DELETE RESTRICT;
    CREATE INDEX idx_containers_consignee_client_id ON containers(consignee_client_id);
  `);
};

exports.down = async function down(knex) {
  await knex.schema.raw(`
    DROP INDEX IF EXISTS idx_containers_consignee_client_id;
    ALTER TABLE containers DROP CONSTRAINT IF EXISTS containers_consignee_client_id_foreign;
    ALTER TABLE containers DROP COLUMN IF EXISTS consignee_client_id;
  `);
};
