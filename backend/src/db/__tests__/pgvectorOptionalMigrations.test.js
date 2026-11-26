// pgvector est facultatif (décision du 2026-11-02) : une base sans l'extension (PostgreSQL local de test sous
// Windows) passe les migrations ; la partie pgvector est sautée. Sur Supabase, où l'extension existe et où ces
// migrations sont déjà appliquées, rien ne change. SQL vérifié sur un Knex simulé (aucune base).
const enablePgvector = require('../migrations/20260110000013_enable_pgvector_and_chat_embeddings');
const vectorIndex = require('../migrations/20260110000016_add_chat_embeddings_vector_index');
const fixSchema = require('../migrations/20261007000001_fix_schema_anomalies');

const squash = (sql) => sql.replace(/\s+/g, ' ').trim();

async function run(migration, direction) {
  const statements = [];
  const raw = jest.fn(async (sql) => statements.push(squash(sql)));
  await migration[direction]({ schema: { raw, alterTable: jest.fn(async () => {}) }, fn: { now: jest.fn() } });
  return statements;
}

const VECTOR_AVAILABLE = "IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'vector') THEN";
const VECTOR_INSTALLED = "IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') THEN";
const TABLE_EXISTS = "IF to_regclass('public.chat_embeddings') IS NOT NULL THEN";

describe('20260110000013_enable_pgvector_and_chat_embeddings', () => {
  it('creates the extension and the table only when pgvector is available, in a single guarded block', async () => {
    const statements = await run(enablePgvector, 'up');
    expect(statements).toHaveLength(1);
    const [sql] = statements;
    expect(sql.startsWith('DO $$ BEGIN')).toBe(true);
    expect(sql).toContain(`${VECTOR_AVAILABLE} CREATE EXTENSION IF NOT EXISTS vector; CREATE TABLE chat_embeddings (`);
    expect(sql).toContain('embedding VECTOR(384)');
    expect(sql).toContain('END IF; END $$;');
  });

  it('down still drops the table only if it exists', async () => {
    expect(await run(enablePgvector, 'down')).toEqual(['DROP TABLE IF EXISTS chat_embeddings']);
  });
});

describe('20260110000016_add_chat_embeddings_vector_index', () => {
  it('creates the hnsw index only when the table exists', async () => {
    const [sql] = await run(vectorIndex, 'up');
    expect(sql).toContain(
      `${TABLE_EXISTS} CREATE INDEX idx_chat_embeddings_embedding ON chat_embeddings USING hnsw (embedding vector_cosine_ops); END IF;`
    );
  });

  it('down is unchanged (IF EXISTS)', async () => {
    expect(await run(vectorIndex, 'down')).toEqual(['DROP INDEX IF EXISTS idx_chat_embeddings_embedding']);
  });
});

describe('20261007000001_fix_schema_anomalies', () => {
  it('up: touches chat_embeddings and the vector extension only when they exist', async () => {
    const sql = (await run(fixSchema, 'up')).join('\n');
    expect(sql).toContain(`${TABLE_EXISTS} ALTER TABLE chat_embeddings ALTER COLUMN created_at TYPE timestamptz`);
    expect(sql).toContain(`${VECTOR_INSTALLED} ALTER EXTENSION vector SET SCHEMA extensions; END IF;`);
    // Aucune instruction pgvector hors d'un bloc conditionnel.
    for (const statement of sql.split('\n')) {
      if (/chat_embeddings|EXTENSION vector/.test(statement)) expect(statement.startsWith('DO $$ BEGIN')).toBe(true);
    }
  });

  it('up: the other fixes are still applied unconditionally', async () => {
    const sql = (await run(fixSchema, 'up')).join('\n');
    expect(sql).toContain('CREATE INDEX idx_vehicles_driver ON vehicles(driver_id);');
    expect(sql).toContain('ALTER FUNCTION set_updated_at() SET search_path = public, pg_temp;');
    expect(sql).toContain('REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon, authenticated;');
    expect(sql).toContain('ALTER TABLE expenses ADD CONSTRAINT expenses_account_number_foreign');
  });

  it('down: same guards', async () => {
    const sql = (await run(fixSchema, 'down')).join('\n');
    expect(sql).toContain(`${VECTOR_INSTALLED} ALTER EXTENSION vector SET SCHEMA public; END IF;`);
    expect(sql).toContain(`${TABLE_EXISTS} ALTER TABLE chat_embeddings ALTER COLUMN created_at TYPE timestamp`);
    for (const statement of sql.split('\n')) {
      if (/chat_embeddings|EXTENSION vector/.test(statement)) expect(statement.startsWith('DO $$ BEGIN')).toBe(true);
    }
  });
});
