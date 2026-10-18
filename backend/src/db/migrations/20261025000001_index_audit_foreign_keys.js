// Index des clés étrangères restées sans index (advisor Supabase « unindexed_foreign_keys ») :
// auteur d'une annulation de mouvement, d'un partage ou d'un import de fichier, auteurs du
// début et de la fin d'une mission. Postgres n'indexe pas une clé étrangère de lui-même : sans
// index, une jointure sur l'auteur ou la vérification de la clé à la suppression d'un compte
// parcourt toute la table.
// Index partiels (WHERE … IS NOT NULL) : ces colonnes sont vides sur la plupart des lignes
// (mouvement non annulé, fichier non importé, mission en cours), et une recherche par égalité
// (« = id ») les utilise quand même.

const FOREIGN_KEYS = [
  ['container_movements', 'cancelled_by'],
  ['import_file_shares', 'shared_by'],
  ['import_files', 'imported_by'],
  ['vehicle_missions', 'created_by'],
  ['vehicle_missions', 'ended_by'],
];

const indexName = (table, column) => `idx_${table}_${column}`;

exports.up = async function up(knex) {
  for (const [table, column] of FOREIGN_KEYS) {
    await knex.schema.raw(`CREATE INDEX IF NOT EXISTS ${indexName(table, column)} ON ${table} (${column}) WHERE ${column} IS NOT NULL;`);
  }
};

exports.down = async function down(knex) {
  for (const [table, column] of FOREIGN_KEYS) {
    await knex.schema.raw(`DROP INDEX IF EXISTS ${indexName(table, column)};`);
  }
};
