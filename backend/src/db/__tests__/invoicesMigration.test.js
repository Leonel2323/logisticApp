// Migration des factures : SQL vérifié sur un Knex simulé (aucune base) ; le comportement réel est contrôlé
// à part, dans une transaction annulée.
const migration = require('../migrations/20261102000001_invoices');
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

describe('20261102000001_invoices — up', () => {
  it('creates the invoices and their frozen lines, and links a file line to its invoice', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/CREATE TABLE invoices \(/);
    expect(sql).toMatch(/CREATE TABLE invoice_lines \(/);
    expect(sql).toMatch(/ALTER TABLE billing_file_lines ADD COLUMN invoice_id integer REFERENCES invoices\(id\) ON DELETE RESTRICT/);
  });

  it('adds the SPC series of the specimens to the counters, like the code', async () => {
    const sql = await run('up');
    expect(listIn(sql, 'document_counters_kind_check')).toEqual([...billing.DOCUMENT_KINDS]);
    expect(billing.DOCUMENT_KINDS).toEqual(['DEB', 'FAC', 'SPC']);
  });

  it('numbers an invoice FAC or SPC + 7 digits, a specimen always in the SPC series', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/number varchar\(10\) NOT NULL UNIQUE/);
    expect(sql).toMatch(/number ~ '\^\(FAC\|SPC\)\[0-9\]\{7\}\$'/);
    expect(sql).toMatch(/is_specimen = \(left\(number, 3\) = 'SPC'\)/);
    expect(sql).toMatch(/verification_code ~ '\^\[A-Z0-9\]\{12\}\$'/);
  });

  it('keeps the kinds and statuses aligned with the code', async () => {
    const sql = await run('up');
    expect(listIn(sql, 'invoices_kind_check')).toEqual([...billing.INVOICE_KINDS]);
    expect(listIn(sql, 'invoices_status_check')).toEqual([...billing.INVOICE_STATUSES]);
    expect(listIn(sql, 'invoice_lines_nature_check')).toEqual([...billing.NATURES]);
  });

  it('checks the formula of the totals in the database', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/prestations_ttc = prestations_ht \+ vat_amount/);
    expect(sql).toMatch(/gross_total = prestations_ttc \+ debours \+ cautions/);
    expect(sql).toMatch(/net_to_pay = gross_total - provisions/);
    expect(sql).toMatch(/kind = 'principale' OR \(prestations_ht = 0 AND vat_amount = 0\)/);
  });

  it('ties a cancellation to its reason, date and author', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/\(status = 'annulee'\) = \(cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL AND cancel_reason IS NOT NULL\)/);
    expect(sql).toMatch(/cancel_reason IS NULL OR length\(btrim\(cancel_reason\)\) >= 5/);
  });

  it('allows one active main invoice per file', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/CREATE UNIQUE INDEX idx_invoices_main ON invoices \(file_id\) WHERE kind = 'principale' AND status = 'emise'/);
  });

  it('keeps an invoice append-only: never deleted, only cancelled once', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/CREATE TRIGGER trg_invoices_guard BEFORE INSERT OR UPDATE OR DELETE ON invoices/);
    expect(sql).toMatch(/Une facture ne se supprime pas/);
    expect(sql).toMatch(/- 'status' - 'cancelled_at' - 'cancelled_by' - 'cancel_reason'/);
    expect(sql).toMatch(/CREATE TRIGGER trg_invoice_lines_frozen BEFORE UPDATE OR DELETE ON invoice_lines/);
  });

  it('issues a main invoice on an open file, a complement on an invoiced one, for the client of the file', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/NEW\.kind = 'principale' AND file\.status <> 'ouvert'/);
    expect(sql).toMatch(/NEW\.kind = 'complement_debours' AND file\.status <> 'facture'/);
    expect(sql).toMatch(/NEW\.client_id IS DISTINCT FROM file\.client_id/);
  });

  it('freezes an invoiced line, except the recovery of a deposit, and frees it when its invoice is cancelled', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/OLD\.invoice_id IS NOT NULL/);
    expect(sql).toMatch(/to_jsonb\(NEW\) - 'recovered_at' - 'updated_at'/);
    expect(sql).toMatch(/SELECT status FROM invoices WHERE id = OLD\.invoice_id\) IS DISTINCT FROM 'annulee'/);
  });

  it('attaches only a justified line to an issued invoice of its own file', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/NEW\.nature = 'prestation' OR \(NEW\.actual_amount IS NOT NULL AND NEW\.receipt_ref IS NOT NULL\)/);
    expect(sql).toMatch(/inv\.file_id = NEW\.file_id AND inv\.status = 'emise'/);
  });

  it('accepts on an invoiced file only a disbursement or a deposit, for the complementary invoice', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/file_status = 'facture' AND NEW\.nature = 'prestation'/);
  });

  it('moves a file to invoiced only with its active main invoice, and freezes it then', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION billing_files_guard\(\)/);
    expect(sql).toMatch(/Dossier facturé : il ne change plus\./);
    expect(sql).toMatch(/kind = 'principale' AND status = 'emise'/);
  });

  it('indexes every foreign key and hides the tables from the Supabase REST API', async () => {
    const sql = await run('up');
    ['invoices (file_id', 'invoices (client_id', 'invoices (issued_by)', 'invoices (cancelled_by)', 'invoice_lines (file_line_id)', 'billing_file_lines (invoice_id)'].forEach(
      (target) => expect(sql).toContain(target)
    );
    ['invoices', 'invoice_lines'].forEach((table) => expect(sql).toContain(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`));
  });
});

describe('20261102000001_invoices — down', () => {
  it('refuses to go back once an invoice exists (its number is used)', async () => {
    await expect(run('down', [{ count: 1 }])).rejects.toThrow('Rollback impossible : 1 facture(s) seraient perdues.');
  });

  it('restores the lot 2 rules and the DEB / FAC counters when nothing was issued', async () => {
    const sql = await run('down', [{ count: 0 }]);
    expect(sql).toMatch(/DROP TABLE IF EXISTS invoice_lines/);
    expect(sql).toMatch(/DROP TABLE IF EXISTS invoices/);
    expect(sql).toMatch(/ALTER TABLE billing_file_lines DROP COLUMN IF EXISTS invoice_id/);
    expect(listIn(sql, 'document_counters_kind_check')).toEqual(['DEB', 'FAC']);
    expect(sql).toMatch(/IF file_status IS NULL OR file_status <> 'ouvert' THEN/);
  });
});
