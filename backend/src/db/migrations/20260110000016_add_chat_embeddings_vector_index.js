// pgvector facultatif (décision du 2026-11-02) : l'index n'est créé que si la table existe.
exports.up = function (knex) {
  return knex.schema.raw(`
    DO $$ BEGIN
      IF to_regclass('public.chat_embeddings') IS NOT NULL THEN
        CREATE INDEX idx_chat_embeddings_embedding ON chat_embeddings USING hnsw (embedding vector_cosine_ops);
      END IF;
    END $$;
  `);
};

exports.down = function (knex) {
  return knex.schema.raw('DROP INDEX IF EXISTS idx_chat_embeddings_embedding');
};
