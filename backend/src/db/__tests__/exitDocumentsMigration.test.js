// Migration des bons de sortie : SQL vérifié sur un Knex simulé (aucune base) ; le comportement réel
// est contrôlé à part, sur la base de développement, dans une transaction annulée.
const migration = require('../migrations/20261028000001_exit_documents');
const exits = require('../../constants/exits');

const squash = (sql) => sql.replace(/\s+/g, ' ').trim();

function fakeKnex(count = 0) {
  const statements = [];
  const raw = jest.fn(async (sql) => {
    statements.push(squash(sql));
    return { rows: [{ count }] };
  });
  return { statements, raw };
}

const upSql = async () => {
  const knex = fakeKnex();
  await migration.up(knex);
  return knex.statements.join('\n');
};

const listIn = (sql, name) =>
  sql
    .match(new RegExp(`${name} CHECK \\(\\w+ IN \\(([^)]+)\\)\\)`))[1]
    .match(/'([^']+)'/g)
    .map((value) => value.slice(1, -1));

describe('20261028000001_exit_documents — up', () => {
  it('creates the document, counter and link tables', async () => {
    const sql = await upSql();
    expect(sql).toMatch(/CREATE TABLE exit_documents \(/);
    expect(sql).toMatch(/CREATE TABLE exit_document_counters \(/);
    expect(sql).toMatch(/CREATE TABLE exit_document_links \(/);
  });

  it('allows a single document per movement, with a unique number', async () => {
    const sql = await upSql();
    expect(sql).toMatch(/movement_id integer NOT NULL UNIQUE REFERENCES container_movements\(id\)/);
    expect(sql).toMatch(/document_number varchar\(20\) NOT NULL UNIQUE/);
    expect(sql).toMatch(/document_number ~ '\^BS-\[0-9\]\{4\}-\[0-9\]\{6\}\$'/);
  });

  it('freezes what comes from elsewhere in a snapshot written once', async () => {
    const sql = await upSql();
    expect(sql).toMatch(/snapshot jsonb NOT NULL/);
  });

  it('enforces the business rules in the database', async () => {
    const sql = await upSql();
    // Export : navire obligatoire ; navire et voyage réservés à l'export ; « autre » : précision obligatoire.
    expect(sql).toMatch(/reason <> 'export' OR length\(btrim\(coalesce\(vessel_name, ''\)\)\) > 0/);
    expect(sql).toMatch(/reason = 'export' OR \(vessel_name IS NULL AND voyage_number IS NULL\)/);
    expect(sql).toMatch(/reason <> 'autre' OR length\(btrim\(coalesce\(reason_note, ''\)\)\) > 0/);
    // Une annulation dit qui, quand et pourquoi — ou rien du tout.
    expect(sql).toMatch(/cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL AND length\(btrim\(coalesce\(cancel_reason, ''\)\)\) > 0/);
  });

  it('keeps the constants in step with the CHECK constraints', async () => {
    const sql = await upSql();
    expect(listIn(sql, 'exit_documents_destination_type_check')).toEqual([...exits.DESTINATION_TYPES]);
    expect(listIn(sql, 'exit_documents_reason_check')).toEqual([...exits.EXIT_REASONS]);
  });

  it('stores only a SHA-256 fingerprint of the share token', async () => {
    const sql = await upSql();
    expect(sql).toMatch(/token_hash char\(64\) NOT NULL UNIQUE/);
    expect(sql).toMatch(/token_hash ~ '\^\[0-9a-f\]\{64\}\$'/);
    expect(sql).not.toMatch(/\btoken (varchar|text)/);
    expect(sql).toMatch(/expires_at timestamptz NOT NULL/);
    expect(sql).toMatch(/\(revoked_at IS NULL\) = \(revoked_by IS NULL\)/);
  });

  it('indexes every foreign key', async () => {
    const sql = await upSql();
    for (const column of ['container_id', 'issued_by', 'cancelled_by']) {
      expect(sql).toMatch(new RegExp(`CREATE INDEX idx_exit_documents_\\w+ ON exit_documents \\(${column}`));
    }
    expect(sql).toMatch(/CREATE INDEX idx_exit_document_links_document ON exit_document_links \(document_id/);
    expect(sql).toMatch(/CREATE INDEX idx_exit_document_links_created_by ON exit_document_links \(created_by\)/);
    expect(sql).toMatch(/CREATE INDEX idx_exit_document_links_revoked_by ON exit_document_links \(revoked_by\) WHERE revoked_by IS NOT NULL/);
  });

  it('makes a document append-only: only its cancellation can change', async () => {
    const sql = await upSql();
    expect(sql).toMatch(/CREATE FUNCTION exit_documents_immutable\(\)/);
    expect(sql).toMatch(/BEFORE UPDATE OR DELETE ON exit_documents/);
    expect(sql).toMatch(/to_jsonb\(NEW\) - 'cancelled_at' - 'cancelled_by' - 'cancel_reason'/);
    expect(sql).toMatch(/suppression interdite/);
    expect(sql).toMatch(/annulé ne peut plus être modifié/);
    // Même sortie de secours que l'historique des mouvements (limitée à la transaction).
    expect(sql).toMatch(/current_setting\('sobro\.allow_history_reset', true\) = 'on'/);
  });

  it('turns row level security on for all three tables', async () => {
    const sql = await upSql();
    for (const table of ['exit_documents', 'exit_document_counters', 'exit_document_links']) {
      expect(sql).toMatch(new RegExp(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`));
    }
  });
});

describe('20261028000001_exit_documents — down', () => {
  it('refuses to drop issued documents', async () => {
    const knex = fakeKnex(3);
    await expect(migration.down(knex)).rejects.toThrow(/Rollback impossible : 3 bon\(s\) de sortie/);
    expect(knex.statements.some((sql) => /DROP /.test(sql))).toBe(false);
  });

  it('drops the objects in dependency order when nothing was issued', async () => {
    const knex = fakeKnex(0);
    await migration.down(knex);
    const all = knex.statements.join('\n');
    expect(all.indexOf('DROP TABLE IF EXISTS exit_document_links')).toBeLessThan(all.indexOf('DROP TABLE IF EXISTS exit_documents;'));
    expect(all).toMatch(/DROP FUNCTION IF EXISTS exit_documents_immutable\(\)/);
  });
});

describe('constants/exits', () => {
  it('are frozen and consistent', () => {
    expect(Object.isFrozen(exits.DESTINATION_TYPES)).toBe(true);
    expect(Object.isFrozen(exits.EXIT_REASONS)).toBe(true);
    expect(exits.DOCUMENT_NUMBER_PATTERN.test('BS-2026-000123')).toBe(true);
    expect(exits.DOCUMENT_NUMBER_PATTERN.test('BS-26-1')).toBe(false);
    expect(exits.VERIFICATION_CODE_PATTERN.test('ABCDEF123456')).toBe(true);
    expect(exits.VERIFICATION_CODE_PATTERN.test('abcdef123456')).toBe(false);
    expect(exits.SHARE_DEFAULT_HOURS).toBeGreaterThanOrEqual(exits.SHARE_MIN_HOURS);
    expect(exits.SHARE_DEFAULT_HOURS).toBeLessThanOrEqual(exits.SHARE_MAX_HOURS);
  });
});
