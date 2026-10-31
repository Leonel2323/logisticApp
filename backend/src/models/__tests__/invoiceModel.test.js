// Factures : écritures sur une transaction simulée (aucune base).
jest.mock('../../config/db', () => jest.fn());

const invoiceModel = require('../invoiceModel');

function fakeTrx(results = {}) {
  const queries = [];
  const trx = jest.fn((table) => {
    const rows = results[table]?.shift() ?? [];
    const query = {
      table,
      where: jest.fn().mockReturnThis(),
      whereIn: jest.fn().mockReturnThis(),
      whereNull: jest.fn().mockReturnThis(),
      forUpdate: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockResolvedValue(rows),
      returning: jest.fn().mockResolvedValue(rows),
      first: jest.fn().mockResolvedValue(Array.isArray(rows) ? rows[0] : rows),
      then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
    };
    queries.push(query);
    return query;
  });
  trx.raw = jest.fn((sql) => sql);
  trx.queries = queries;
  return trx;
}

describe('invoiceModel', () => {
  it('converts the bigint amounts (text from PostgreSQL) once, a negative net included', async () => {
    const trx = fakeTrx({ 'invoices as i': [{ id: 30, prestations_ht: '50000', vat_amount: '9625', prestations_ttc: '59625', debours: '0', cautions: '0', gross_total: '59625', provisions: '60000', net_to_pay: '-375' }] });
    await expect(invoiceModel.findById(30, trx)).resolves.toMatchObject({ gross_total: 59625, provisions: 60000, net_to_pay: -375 });
  });

  it('stores the snapshot as JSON', async () => {
    const trx = fakeTrx({ invoices: [[{ id: 30 }]], 'invoices as i': [{ id: 30 }] });
    await invoiceModel.insert({ number: 'SPC2600001', snapshot: { client: { name: 'KREW' } } }, trx);
    expect(trx.queries[0].insert).toHaveBeenCalledWith({ number: 'SPC2600001', snapshot: '{"client":{"name":"KREW"}}' });
  });

  it('attaches only the lines of the file that are not invoiced yet', async () => {
    const trx = fakeTrx();
    await invoiceModel.attachLines(30, 12, [1, 2], trx);
    const [query] = trx.queries;
    expect(query.table).toBe('billing_file_lines');
    expect(query.where).toHaveBeenCalledWith({ file_id: 12 });
    expect(query.whereIn).toHaveBeenCalledWith('id', [1, 2]);
    expect(query.whereNull).toHaveBeenCalledWith('invoice_id');
    expect(query.update).toHaveBeenCalledWith({ invoice_id: 30 });
  });

  it('frees the lines of a cancelled invoice', async () => {
    const trx = fakeTrx();
    await invoiceModel.releaseLines(30, trx);
    expect(trx.queries[0].where).toHaveBeenCalledWith({ invoice_id: 30 });
    expect(trx.queries[0].update).toHaveBeenCalledWith({ invoice_id: null });
  });

  it('locks the invoice row before reading it', async () => {
    const trx = fakeTrx({ invoices: [{ id: 30 }], 'invoices as i': [{ id: 30, gross_total: '1', net_to_pay: '1' }] });
    await invoiceModel.lockById(30, trx);
    expect(trx.queries[0].forUpdate).toHaveBeenCalled();
  });
});
