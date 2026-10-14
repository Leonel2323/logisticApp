// Index des filtres de GET /clients :
// - search : ILIKE '%…%' sur name et code → index trigram (GIN), un B-tree ne
//   sert pas avec un joker en tête ;
// - type   : égalité → B-tree.
// Sur Supabase, les extensions vivent dans le schéma « extensions ».
exports.up = async function (knex) {
  await knex.schema.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;');
  await knex.schema.raw(`
    CREATE INDEX idx_clients_name_trgm ON clients USING gin (name extensions.gin_trgm_ops);
    CREATE INDEX idx_clients_code_trgm ON clients USING gin (code extensions.gin_trgm_ops);
    CREATE INDEX idx_clients_type ON clients(type);
  `);
};

exports.down = async function (knex) {
  await knex.schema.raw(`
    DROP INDEX IF EXISTS idx_clients_type;
    DROP INDEX IF EXISTS idx_clients_code_trgm;
    DROP INDEX IF EXISTS idx_clients_name_trgm;
  `);
  await knex.schema.raw('DROP EXTENSION IF EXISTS pg_trgm;');
};
