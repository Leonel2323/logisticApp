jest.mock('../../config/db', () => jest.fn());

const db = require('../../config/db');
const auditLogModel = require('../auditLogModel');

function chain({ rows = [], first } = {}) {
  const query = {};
  ['select', 'where', 'whereRaw', 'orderBy', 'limit', 'offset', 'count', 'insert'].forEach((method) => {
    query[method] = jest.fn(() => query);
  });
  query.first = jest.fn().mockResolvedValue(first);
  query.then = (resolve, reject) => Promise.resolve(rows).then(resolve, reject);
  return query;
}

afterEach(() => {
  jest.clearAllMocks();
});

describe('insert', () => {
  it('inserts in the given transaction, details serialized as JSON', async () => {
    const query = chain();
    const trx = jest.fn(() => query);

    await auditLogModel.insert({ user_id: 4, action: 'user.update', resource: 'users', resource_id: '7', details: { role: 'viewer' }, ip: null }, trx);

    expect(trx).toHaveBeenCalledWith('audit_logs');
    expect(query.insert).toHaveBeenCalledWith({
      user_id: 4,
      action: 'user.update',
      resource: 'users',
      resource_id: '7',
      details: '{"role":"viewer"}',
      ip: null,
    });
    expect(db).not.toHaveBeenCalled();
  });

  it('uses the default connection outside a transaction, and stores no details as null', async () => {
    const query = chain();
    db.mockReturnValue(query);

    await auditLogModel.insert({ user_id: null, action: 'auth.login_failed', resource: 'auth', resource_id: null, details: null, ip: '10.0.0.8' });

    expect(query.insert).toHaveBeenCalledWith(expect.objectContaining({ details: null }));
  });
});

describe('findAll', () => {
  it('filters, sorts the most recent first and paginates', async () => {
    const countQuery = chain({ first: { count: '120' } });
    const dataQuery = chain({ rows: [{ id: 1 }] });
    db.mockReturnValueOnce(countQuery).mockReturnValueOnce(dataQuery);

    const result = await auditLogModel.findAll({
      user_id: 4,
      action: 'user.update',
      resource: 'users',
      resource_id: '7',
      from: '2026-10-01',
      to: '2026-10-11',
      page: 2,
      limit: 50,
    });

    for (const query of [countQuery, dataQuery]) {
      expect(query.where).toHaveBeenCalledWith('user_id', 4);
      expect(query.where).toHaveBeenCalledWith('action', 'user.update');
      expect(query.where).toHaveBeenCalledWith('resource', 'users');
      expect(query.where).toHaveBeenCalledWith('resource_id', '7');
      // Journées entières, à l'heure de Douala ; « to » est inclus.
      expect(query.whereRaw).toHaveBeenCalledWith("created_at >= (?::date)::timestamp AT TIME ZONE 'Africa/Douala'", ['2026-10-01']);
      expect(query.whereRaw).toHaveBeenCalledWith("created_at < (?::date + 1)::timestamp AT TIME ZONE 'Africa/Douala'", ['2026-10-11']);
    }
    expect(dataQuery.orderBy).toHaveBeenCalledWith([{ column: 'created_at', order: 'desc' }, { column: 'id', order: 'desc' }]);
    expect(dataQuery.offset).toHaveBeenCalledWith(50);
    expect(result).toEqual({ data: [{ id: 1 }], pagination: { page: 2, limit: 50, total: 120, totalPages: 3 } });
  });

  it('applies no filter by default: page 1, 50 entries', async () => {
    const countQuery = chain({ first: { count: '0' } });
    const dataQuery = chain();
    db.mockReturnValueOnce(countQuery).mockReturnValueOnce(dataQuery);

    const result = await auditLogModel.findAll();

    expect(countQuery.where).not.toHaveBeenCalled();
    expect(countQuery.whereRaw).not.toHaveBeenCalled();
    expect(dataQuery.limit).toHaveBeenCalledWith(50);
    expect(result.pagination).toEqual({ page: 1, limit: 50, total: 0, totalPages: 0 });
  });
});
