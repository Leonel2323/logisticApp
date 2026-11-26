// pgvector est facultatif (décision du 2026-11-02) : sans l'extension (PostgreSQL local de test sous Windows),
// ni l'extension ni la table chat_embeddings ne sont créées. Sur Supabase, déjà appliquée, rien ne change.
exports.up = async function (knex) {
  await knex.schema.raw(`
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'vector') THEN
        CREATE EXTENSION IF NOT EXISTS vector;
        CREATE TABLE chat_embeddings (
          id SERIAL PRIMARY KEY,
          content TEXT NOT NULL,
          embedding VECTOR(384),
          metadata JSONB,
          created_at TIMESTAMP DEFAULT NOW()
        );
      END IF;
    END $$;
  `);
};

exports.down = async function (knex) {
  await knex.schema.raw('DROP TABLE IF EXISTS chat_embeddings');
};
