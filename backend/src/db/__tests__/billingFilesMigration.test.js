// Migration des dossiers DEB : SQL vérifié sur un Knex simulé (aucune base) ; le comportement réel est
// contrôlé à part, dans une transaction annulée.
const migration = require('../migrations/20261101000001_billing_files');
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

describe('20261101000001_billing_files — up', () => {
  it('creates the files, their containers and their lines', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/CREATE TABLE billing_files \(/);
    expect(sql).toMatch(/CREATE TABLE billing_file_containers \(/);
    expect(sql).toMatch(/CREATE TABLE billing_file_lines \(/);
  });

  it('numbers a file DEB + 7 digits, unique', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/number varchar\(10\) NOT NULL UNIQUE/);
    expect(sql).toMatch(/number ~ '\^DEB\[0-9\]\{7\}\$'/);
  });

  it('keeps the statuses, natures, receipt types and payment modes aligned with the code', async () => {
    const sql = await run('up');
    expect(listIn(sql, 'billing_files_status_check')).toEqual([...billing.FILE_STATUSES]);
    expect(listIn(sql, 'billing_file_lines_nature_check')).toEqual([...billing.NATURES]);
    expect(listIn(sql, 'billing_file_lines_receipt_type_check')).toEqual([...billing.RECEIPT_TYPES]);
    expect(listIn(sql, 'billing_file_lines_paid_from_check')).toEqual([...billing.PAID_FROM]);
  });

  it('bounds quantities and amounts like the code', async () => {
    const sql = await run('up');
    expect(sql).toMatch(new RegExp(`quantity BETWEEN 1 AND ${billing.LINE_QUANTITY_MAX}`));
    ['unit_price', 'estimated_amount', 'actual_amount', 'taxable_value'].forEach((column) => {
      expect(sql).toMatch(new RegExp(`${column} IS NULL OR ${column} BETWEEN 0 AND ${billing.AMOUNT_MAX}`));
    });
  });

  it('protects clients, bookings, containers, catalogue labels and third parties used by a file', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/client_id integer NOT NULL REFERENCES clients\(id\) ON DELETE RESTRICT/);
    expect(sql).toMatch(/booking_id integer REFERENCES bookings\(id\) ON DELETE RESTRICT/);
    expect(sql).toMatch(/container_id integer NOT NULL REFERENCES containers\(id\) ON DELETE RESTRICT/);
    expect(sql).toMatch(/item_id integer NOT NULL REFERENCES billing_items\(id\) ON DELETE RESTRICT/);
    expect(sql).toMatch(/third_party_id integer REFERENCES third_parties\(id\) ON DELETE RESTRICT/);
  });

  it('gives a service no third party, no receipt and an amount equal to quantity × unit price', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/CONSTRAINT billing_file_lines_service_check CHECK \( nature <> 'prestation' OR \(/);
    expect(sql).toMatch(/third_party_id IS NULL AND receipt_type IS NULL AND receipt_ref IS NULL/);
    expect(sql).toMatch(/actual_amount = quantity \* unit_price/);
  });

  it('requires a third party on a disbursement or a deposit, one document per line', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/CONSTRAINT billing_file_lines_outlay_check CHECK \( nature = 'prestation' OR \( third_party_id IS NOT NULL AND quantity = 1 AND unit_price IS NULL \) \)/);
  });

  it('keeps a receipt whole (type and reference together) and only on a line with its real amount', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/\(receipt_type IS NULL\) = \(receipt_ref IS NULL\)/);
    expect(sql).toMatch(/receipt_type IS NULL OR actual_amount IS NOT NULL/);
    expect(sql).toMatch(/receipt_date IS NULL OR receipt_ref IS NOT NULL/);
  });

  it('records a recovery only on a paid deposit', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/recovered_at IS NULL OR \(nature = 'caution' AND actual_amount IS NOT NULL\)/);
  });

  it('ties a cancellation to its reason, date and author', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/\(status = 'annule'\) = \(cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL AND cancel_reason IS NOT NULL\)/);
  });

  it('copies the nature of the catalogue label, checks the receipt type and locks the label (trigger)', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/CREATE TRIGGER trg_billing_file_lines_check BEFORE INSERT OR UPDATE OR DELETE ON billing_file_lines/);
    expect(sql).toMatch(/NEW\.nature IS DISTINCT FROM item\.nature/);
    expect(sql).toMatch(/NOT \(NEW\.receipt_type = ANY \(item\.allowed_receipt_types\)\)/);
    expect(sql).toMatch(/UPDATE billing_items SET locked_at = now\(\) WHERE id = NEW\.item_id AND locked_at IS NULL/);
  });

  it('never moves a line to another file or label', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/NEW\.file_id IS DISTINCT FROM OLD\.file_id OR NEW\.item_id IS DISTINCT FROM OLD\.item_id/);
  });

  it('only changes lines and containers of an open file', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/CREATE TRIGGER trg_billing_file_containers_open BEFORE INSERT OR DELETE ON billing_file_containers/);
    expect((sql.match(/status <> 'ouvert'/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it('never deletes a file (its DEB number is used) and freezes a cancelled one', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/CREATE TRIGGER trg_billing_files_guard BEFORE UPDATE OR DELETE ON billing_files/);
    expect(sql).toMatch(/OLD\.status = 'annule'/);
    expect(sql).toMatch(/NEW\.number IS DISTINCT FROM OLD\.number OR NEW\.opened_on IS DISTINCT FROM OLD\.opened_on/);
  });

  it('keeps an old Excel reference unique, whatever the case', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/CREATE UNIQUE INDEX idx_billing_files_legacy_ref ON billing_files \(upper\(legacy_ref\)\) WHERE legacy_ref IS NOT NULL/);
  });

  it('indexes every foreign key', async () => {
    const sql = await run('up');
    [
      'billing_files (client_id)',
      'billing_files (booking_id)',
      'billing_files (created_by)',
      'billing_files (cancelled_by)',
      'billing_file_containers (container_id)',
      'billing_file_lines (file_id',
      'billing_file_lines (item_id)',
      'billing_file_lines (third_party_id)',
      'billing_file_lines (created_by)',
    ].forEach((target) => expect(sql).toContain(target));
  });

  it('hides the tables from the Supabase REST API (RLS without policy)', async () => {
    const sql = await run('up');
    ['billing_files', 'billing_file_containers', 'billing_file_lines'].forEach((table) =>
      expect(sql).toContain(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`)
    );
  });

  it('accepts file drafts, added to the list of forms of its time', async () => {
    const sql = await run('up');
    expect(listIn(sql, 'form_drafts_resource_check')).toEqual(['bookings', 'containers', 'clients', 'vehicles', 'drivers', 'fuel', 'billing_files']);
  });
});

describe('20261101000001_billing_files — down', () => {
  it('refuses to go back once a file exists (its DEB number is used)', async () => {
    await expect(run('down', [{ count: 2 }])).rejects.toThrow('Rollback impossible : 2 dossier(s) DEB seraient perdus.');
  });

  it('drops the tables and restores the list of draft forms when nothing was recorded', async () => {
    const sql = await run('down', [{ count: 0 }]);
    expect(sql).toMatch(/DROP TABLE IF EXISTS billing_file_lines/);
    expect(sql).toMatch(/DROP TABLE IF EXISTS billing_file_containers/);
    expect(sql).toMatch(/DROP TABLE IF EXISTS billing_files/);
    expect(sql).toMatch(/DELETE FROM form_drafts WHERE resource = 'billing_files'/);
    expect(listIn(sql, 'form_drafts_resource_check')).not.toContain('billing_files');
  });
});
