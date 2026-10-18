jest.mock('../../config/db', () => jest.fn());

const db = require('../../config/db');
const userModel = require('../userModel');

// Requête Knex simulée, chaînable et « thenable » (await renvoie `rows`).
function chain({ rows = [], first } = {}) {
  const query = {};
  ['select', 'where', 'whereRaw', 'orderBy', 'limit', 'offset', 'count', 'insert', 'update', 'forUpdate', 'clone'].forEach((method) => {
    query[method] = jest.fn(() => query);
  });
  query.first = jest.fn().mockResolvedValue(first);
  query.returning = jest.fn().mockResolvedValue(rows);
  query.del = jest.fn().mockResolvedValue(1);
  query.then = (resolve, reject) => Promise.resolve(rows).then(resolve, reject);
  return query;
}

const selected = (query, method = 'select') => query[method].mock.calls.flat(2);

afterEach(() => {
  jest.clearAllMocks();
});

describe('colonnes exposées : jamais password_hash', () => {
  it('findById selects the public columns, account status included', async () => {
    const query = chain({ first: { id: 1 } });
    db.mockReturnValue(query);

    await userModel.findById(1);

    expect(selected(query)).toEqual(expect.arrayContaining(['id', 'email', 'role', 'is_active', 'can_import', 'must_change_password']));
    expect(selected(query)).not.toContain('password_hash');
    expect(selected(query)).not.toContain('*');
  });

  it('create and update return the public columns, never the hash', async () => {
    const insert = chain({ rows: [{ id: 3 }] });
    const update = chain({ rows: [{ id: 3 }] });
    db.mockReturnValueOnce(insert).mockReturnValueOnce(update);

    await expect(userModel.create({ email: 'nouveau@example.com', password_hash: 'hash' })).resolves.toEqual({ id: 3 });
    await expect(userModel.update(3, { full_name: 'Nouveau Nom' })).resolves.toEqual({ id: 3 });

    for (const query of [insert, update]) {
      expect(selected(query, 'returning')).not.toContain('password_hash');
      expect(selected(query, 'returning')).not.toContain('*');
    }
  });
});

describe('findAll', () => {
  it('filters by role and status, sorts by name and paginates', async () => {
    const countQuery = chain({ first: { count: '41' } });
    const dataQuery = chain({ rows: [{ id: 1 }] });
    db.mockReturnValueOnce(countQuery).mockReturnValueOnce(dataQuery);

    const result = await userModel.findAll({ role: 'viewer', is_active: false, page: 2, limit: 20 });

    for (const query of [countQuery, dataQuery]) {
      expect(query.where).toHaveBeenCalledWith('role', 'viewer');
      expect(query.where).toHaveBeenCalledWith('is_active', false);
    }
    expect(selected(dataQuery)).not.toContain('password_hash');
    expect(dataQuery.orderBy).toHaveBeenCalledWith('full_name');
    expect(dataQuery.offset).toHaveBeenCalledWith(20);
    expect(result).toEqual({ data: [{ id: 1 }], pagination: { page: 2, limit: 20, total: 41, totalPages: 3 } });
  });

  it('does not filter on is_active when it is absent', async () => {
    const countQuery = chain({ first: { count: '0' } });
    db.mockReturnValueOnce(countQuery).mockReturnValueOnce(chain());

    const result = await userModel.findAll();

    expect(countQuery.where).not.toHaveBeenCalled();
    expect(result.pagination).toEqual({ page: 1, limit: 10, total: 0, totalPages: 0 });
  });

  it('searches the name or the e-mail, case aside, and filters the temporary passwords', async () => {
    const countQuery = chain({ first: { count: '1' } });
    db.mockReturnValueOnce(countQuery).mockReturnValueOnce(chain());

    await userModel.findAll({ search: 'awa_%', must_change_password: true });

    expect(countQuery.where).toHaveBeenCalledWith('must_change_password', true);
    const group = countQuery.where.mock.calls.find(([arg]) => typeof arg === 'function')[0];
    const qb = { whereRaw: jest.fn(() => qb), orWhereRaw: jest.fn(() => qb) };
    group(qb);
    // Caractères spéciaux de LIKE échappés : « awa_% » est cherché tel quel.
    expect(qb.whereRaw).toHaveBeenCalledWith('full_name ILIKE ?', ['%awa\\_\\%%']);
    expect(qb.orWhereRaw).toHaveBeenCalledWith('email ILIKE ?', ['%awa\\_\\%%']);
  });
});

describe('getStats', () => {
  it('counts the accounts by status, temporary password, delegated import and role (every role, even at zero)', async () => {
    db.raw = jest.fn((sql) => sql);
    const totals = chain({ first: { total: 9, active: 8, inactive: 1, temporary_password: 2, import_delegated: 1 } });
    totals.groupBy = jest.fn(() => totals);
    const roles = chain({ rows: [{ role: 'admin', count: 2 }, { role: 'operator', count: 6 }, { role: 'viewer', count: 1 }] });
    roles.groupBy = jest.fn(() => roles);
    db.mockReturnValueOnce(totals).mockReturnValueOnce(roles);

    await expect(userModel.getStats()).resolves.toEqual({
      total: 9,
      active: 8,
      inactive: 1,
      temporary_password: 2,
      import_delegated: 1,
      by_role: { admin: 2, supervisor: 0, operator: 6, viewer: 1 },
    });
  });
});

describe('authentification', () => {
  it('findByEmail ignores the case (one account per address)', async () => {
    const query = chain({ first: { id: 1, password_hash: 'hash' } });
    db.mockReturnValue(query);

    await expect(userModel.findByEmail('Admin@Example.com')).resolves.toMatchObject({ id: 1 });
    expect(query.whereRaw).toHaveBeenCalledWith('lower(email) = ?', ['admin@example.com']);
  });

  it('findPasswordHash returns only the hash of the account', async () => {
    const query = chain({ first: { password_hash: 'hash' } });
    db.mockReturnValue(query);

    await expect(userModel.findPasswordHash(4)).resolves.toBe('hash');
    expect(query.select).toHaveBeenCalledWith('password_hash');
    expect(query.where).toHaveBeenCalledWith({ id: 4 });
  });

  it('findPasswordHash returns undefined for an unknown account', async () => {
    db.mockReturnValue(chain({ first: undefined }));

    await expect(userModel.findPasswordHash(99)).resolves.toBeUndefined();
  });
});

describe('transactions', () => {
  it('lockActiveAdmins locks the active admins rows (FOR UPDATE) inside the transaction', async () => {
    const query = chain({ rows: [{ id: 1 }, { id: 5 }] });
    const trx = jest.fn(() => query);

    await expect(userModel.lockActiveAdmins(trx)).resolves.toEqual([1, 5]);
    expect(trx).toHaveBeenCalledWith('users');
    expect(query.where).toHaveBeenCalledWith({ role: 'admin', is_active: true });
    expect(query.forUpdate).toHaveBeenCalled();
    expect(db).not.toHaveBeenCalled();
  });

  it('update runs inside the given transaction', async () => {
    const query = chain({ rows: [{ id: 3 }] });
    const trx = jest.fn(() => query);

    await userModel.update(3, { role: 'viewer' }, trx);

    expect(trx).toHaveBeenCalledWith('users');
    expect(db).not.toHaveBeenCalled();
  });
});
