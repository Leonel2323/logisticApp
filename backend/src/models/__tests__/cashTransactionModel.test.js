jest.mock('../../config/db', () => {
  const db = jest.fn();
  db.raw = jest.fn();
  return db;
});

const db = require('../../config/db');
const cashModel = require('../cashTransactionModel');

function chain({ rows = [], first } = {}) {
  const query = {};
  ['select', 'where', 'whereNot', 'orderBy', 'limit', 'offset', 'count', 'forUpdate'].forEach((method) => {
    query[method] = jest.fn(() => query);
  });
  query.first = jest.fn().mockResolvedValue(first);
  query.then = (resolve, reject) => Promise.resolve(rows).then(resolve, reject);
  return query;
}

afterEach(() => {
  jest.clearAllMocks();
});

describe('lockLedger', () => {
  it('takes a transaction-scoped advisory lock: cash writes are serialised', async () => {
    const trx = { raw: jest.fn().mockResolvedValue({}) };

    await cashModel.lockLedger(trx);

    expect(trx.raw).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(?)', [cashModel.LEDGER_LOCK_KEY]);
  });
});

describe('append', () => {
  it('computes the running balance in SQL from the last entry (no floating point in JavaScript)', async () => {
    const row = { id: 3, balance_after: '84999.50', negative: false };
    const trx = { raw: jest.fn().mockResolvedValue({ rows: [row] }) };

    const result = await cashModel.append(
      { transaction_type: 'OUT', amount: 15000.5, transaction_date: '2026-10-09', created_by: 2 },
      trx
    );

    const [sql, bindings] = trx.raw.mock.calls[0];
    expect(sql).toContain('INSERT INTO cash_transactions');
    expect(sql).toContain('ORDER BY id DESC');
    expect(sql).toContain('RETURNING');
    expect(sql).not.toMatch(/15000/); // valeurs toujours passées en paramètres
    expect(bindings).toEqual(expect.arrayContaining(['OUT', 15000.5, '2026-10-09', 2]));
    expect(result).toEqual(row);
  });

  it('stores the reversal link and reason when given', async () => {
    const trx = { raw: jest.fn().mockResolvedValue({ rows: [{ id: 4 }] }) };

    await cashModel.append(
      { transaction_type: 'IN', amount: '100.00', transaction_date: '2026-10-10', created_by: 2, reversal_of: 3, reversal_reason: 'Erreur' },
      trx
    );

    expect(trx.raw.mock.calls[0][1]).toEqual(expect.arrayContaining([3, 'Erreur']));
  });
});

describe('lectures', () => {
  it('findAll filters by type and period, most recent first, paginated', async () => {
    const countQuery = chain({ first: { count: '3' } });
    const dataQuery = chain({ rows: [{ id: 3 }] });
    db.mockReturnValueOnce(countQuery).mockReturnValueOnce(dataQuery);

    const result = await cashModel.findAll({ transaction_type: 'IN', from: '2026-10-01', to: '2026-10-10', page: 1, limit: 50 });

    for (const query of [countQuery, dataQuery]) {
      expect(query.where).toHaveBeenCalledWith('transaction_type', 'IN');
      expect(query.where).toHaveBeenCalledWith('transaction_date', '>=', '2026-10-01');
      expect(query.where).toHaveBeenCalledWith('transaction_date', '<=', '2026-10-10');
    }
    expect(dataQuery.orderBy).toHaveBeenCalledWith([{ column: 'id', order: 'desc' }]);
    expect(result).toEqual({ data: [{ id: 3 }], pagination: { page: 1, limit: 50, total: 3, totalPages: 1 } });
  });

  it('findAll applies no filter by default', async () => {
    const countQuery = chain({ first: { count: '0' } });
    db.mockReturnValueOnce(countQuery).mockReturnValueOnce(chain());

    await cashModel.findAll();

    expect(countQuery.where).not.toHaveBeenCalled();
  });

  it('findById, findByIdForUpdate (row lock) and findReversalOf', async () => {
    const plain = chain({ first: { id: 7 } });
    db.mockReturnValueOnce(plain);
    await expect(cashModel.findById(7)).resolves.toEqual({ id: 7 });

    const locked = chain({ first: { id: 7 } });
    const trx = jest.fn(() => locked);
    await expect(cashModel.findByIdForUpdate(7, trx)).resolves.toEqual({ id: 7 });
    expect(locked.forUpdate).toHaveBeenCalled();

    const reversal = chain({ first: { id: 11 } });
    const trx2 = jest.fn(() => reversal);
    await expect(cashModel.findReversalOf(7, trx2)).resolves.toEqual({ id: 11 });
    expect(reversal.where).toHaveBeenCalledWith({ reversal_of: 7 });
  });

  it('getBalance returns the balance after the last entry, "0.00" for an empty ledger', async () => {
    db.mockReturnValueOnce(chain({ first: { balance_after: '1250.75' } }));
    await expect(cashModel.getBalance()).resolves.toBe('1250.75');

    db.mockReturnValueOnce(chain({ first: undefined }));
    await expect(cashModel.getBalance()).resolves.toBe('0.00');
  });
});
