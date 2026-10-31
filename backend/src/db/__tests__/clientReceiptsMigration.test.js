// Migration des encaissements : SQL vérifié sur un Knex simulé (aucune base) ; le comportement réel est
// contrôlé à part, dans une transaction annulée.
const migration = require('../migrations/20261103000001_client_receipts');
const billing = require('../../constants/billing');

const squash = (sql) => sql.replace(/\s+/g, ' ').trim();

function fakeKnex(rows = [{ count: 0 }]) {
  const statements = [];
  const raw = jest.fn(async (sql) => {
    statements.push(squash(sql));
    return { rows };
  });
  return { statements, raw };
}

const run = async (direction, rows) => {
  const knex = fakeKnex(rows);
  await migration[direction](knex);
  return knex.statements.join('\n');
};

const listIn = (sql, constraint) => {
  const match = sql.match(new RegExp(`${constraint} CHECK \\(\\w+ IN \\(([^)]+)\\)\\)`));
  return match[1].match(/'([^']+)'/g).map((value) => value.slice(1, -1));
};

describe('20261103000001_client_receipts — up', () => {
  it('creates the receipts of a file, never deleted with their file or client', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/CREATE TABLE client_receipts \(/);
    expect(sql).toMatch(/file_id integer NOT NULL REFERENCES billing_files\(id\) ON DELETE RESTRICT/);
    expect(sql).toMatch(/client_id integer NOT NULL REFERENCES clients\(id\) ON DELETE RESTRICT/);
    expect(sql).toMatch(/amount bigint NOT NULL CHECK \(amount > 0\)/);
  });

  it('keeps the kinds and the payment methods aligned with the code', async () => {
    const sql = await run('up');
    expect(listIn(sql, 'client_receipts_kind_check')).toEqual([...billing.RECEIPT_KINDS]);
    expect(listIn(sql, 'client_receipts_method_check')).toEqual([...billing.PAYMENT_METHODS]);
    expect(billing.RECEIPT_KINDS).toEqual(['provision', 'reglement', 'remboursement']);
  });

  it('asks a reference for anything but cash, and a reason of 5 characters to reverse', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/method = 'especes' OR reference IS NOT NULL/);
    expect(sql).toMatch(/length\(btrim\(reverse_reason\)\) >= 5/);
    expect(sql).toMatch(/\(reversed_at IS NOT NULL\) = \(reversed_by IS NOT NULL\)/);
  });

  it('is append-only: a guard trigger refuses deletion and any change but the reversal', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/CREATE TRIGGER trg_client_receipts_guard BEFORE INSERT OR UPDATE OR DELETE ON client_receipts/);
    expect(sql).toMatch(/Un encaissement ne se supprime pas/);
    expect(sql).toMatch(/Encaissement annulé : il ne change plus/);
  });

  it('checks the file on insertion: provision before the settlement, settlement on an invoiced file, own client', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/NEW\.kind = 'provision' AND file\.status NOT IN \('ouvert', 'facture'\)/);
    expect(sql).toMatch(/NEW\.kind = 'reglement' AND file\.status <> 'facture'/);
    expect(sql).toMatch(/NEW\.client_id IS DISTINCT FROM file\.client_id/);
  });

  it('is hidden from the Supabase REST API (RLS without policy)', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/ALTER TABLE client_receipts ENABLE ROW LEVEL SECURITY/);
  });
});

describe('20261103000001_client_receipts — down', () => {
  it('refuses to roll back once a receipt exists', async () => {
    await expect(run('down', [{ count: '2' }])).rejects.toThrow(/2 encaissement/);
  });

  it('drops the table and its guard when empty', async () => {
    const sql = await run('down');
    expect(sql).toMatch(/DROP TABLE IF EXISTS client_receipts/);
    expect(sql).toMatch(/DROP FUNCTION IF EXISTS client_receipts_guard\(\)/);
  });
});
