jest.mock('../../config/db', () => jest.fn());

const db = require('../../config/db');
const containerMovementModel = require('../containerMovementModel');

// Requête Knex simulée, chaînable et « thenable » ; first() renvoie `first`.
function chain({ rows = [], first } = {}) {
  const query = {};
  ['where', 'whereNull', 'whereNotNull', 'leftJoin', 'select', 'count', 'orderBy', 'limit', 'offset'].forEach((method) => {
    query[method] = jest.fn(() => query);
  });
  query.first = jest.fn().mockResolvedValue(first);
  query.then = (resolve, reject) => Promise.resolve(rows).then(resolve, reject);
  return query;
}

// Une requête simulée par table, consommées dans l'ordre des appels.
function mockTables(tables) {
  const queues = Object.fromEntries(Object.entries(tables).map(([name, list]) => [name, [...list]]));
  db.mockImplementation((table) => {
    const next = queues[table]?.shift();
    if (!next) throw new Error(`Requête inattendue sur ${table}`);
    return next;
  });
}

const TABLE = 'container_movements as m';
const NAMED_COLUMNS = [
  'm.*',
  'v.plate_number as vehicle_plate',
  'd.first_name as driver_first_name',
  'd.last_name as driver_last_name',
  'u.full_name as user_full_name',
  'cu.full_name as cancelled_by_full_name',
];

afterEach(() => {
  jest.clearAllMocks();
});

describe('read only', () => {
  it('exposes no write function: the history only grows through mark-processed / cancel-processing', () => {
    expect(Object.keys(containerMovementModel).sort()).toEqual(['findAll', 'findByContainerId', 'findById']);
  });
});

describe('findAll', () => {
  it('filters, paginates (10 rows by default) and sorts the most recent first', async () => {
    const countQuery = chain({ first: { count: '23' } });
    const dataQuery = chain({ rows: [{ id: 3, driver_first_name: 'Paul', driver_last_name: 'Ngono' }] });
    mockTables({ [TABLE]: [countQuery, dataQuery] });

    const result = await containerMovementModel.findAll({ container_id: 5, movement_type: 'IN', page: 2 });

    for (const query of [countQuery, dataQuery]) {
      expect(query.where).toHaveBeenCalledWith('m.container_id', 5);
      expect(query.where).toHaveBeenCalledWith('m.movement_type', 'IN');
    }
    expect(dataQuery.limit).toHaveBeenCalledWith(10);
    expect(dataQuery.offset).toHaveBeenCalledWith(10);
    expect(dataQuery.orderBy).toHaveBeenCalledWith([
      { column: 'm.movement_datetime', order: 'desc' },
      { column: 'm.id', order: 'desc' },
    ]);
    expect(result).toEqual({
      data: [{ id: 3, driver_name: 'Paul Ngono' }],
      pagination: { page: 2, limit: 10, total: 23, totalPages: 3 },
    });
  });

  it('filters the cancelled or the active movements', async () => {
    const cancelled = chain({ first: { count: '0' } });
    mockTables({ [TABLE]: [cancelled, chain()] });
    await containerMovementModel.findAll({ is_cancelled: true });
    expect(cancelled.whereNotNull).toHaveBeenCalledWith('m.cancelled_at');

    const active = chain({ first: { count: '0' } });
    mockTables({ [TABLE]: [active, chain()] });
    await containerMovementModel.findAll({ is_cancelled: false });
    expect(active.whereNull).toHaveBeenCalledWith('m.cancelled_at');
  });

  it('names the container, the vehicle, the driver and the users, never a whole user row', async () => {
    const dataQuery = chain();
    mockTables({ [TABLE]: [chain({ first: { count: '0' } }), dataQuery] });

    await containerMovementModel.findAll();

    expect(dataQuery.leftJoin).toHaveBeenCalledWith('containers as c', 'c.id', 'm.container_id');
    expect(dataQuery.leftJoin).toHaveBeenCalledWith('users as u', 'u.id', 'm.user_id');
    expect(dataQuery.leftJoin).toHaveBeenCalledWith('users as cu', 'cu.id', 'm.cancelled_by');
    expect(dataQuery.select.mock.calls.flat()).toEqual([...NAMED_COLUMNS, 'c.container_number']);
  });
});

describe('findById', () => {
  it('returns the named movement, or null when it does not exist', async () => {
    mockTables({ [TABLE]: [chain({ first: { id: 7, driver_first_name: null, driver_last_name: null } })] });
    await expect(containerMovementModel.findById(7)).resolves.toEqual({ id: 7, driver_name: null });

    mockTables({ [TABLE]: [chain({ first: undefined })] });
    await expect(containerMovementModel.findById(99)).resolves.toBeNull();
  });
});

describe('findByContainerId', () => {
  it('returns the history of one container, most recent first', async () => {
    const query = chain({ rows: [{ id: 2 }] });
    mockTables({ [TABLE]: [query] });

    await expect(containerMovementModel.findByContainerId(5)).resolves.toEqual([{ id: 2, driver_name: null }]);
    expect(query.where).toHaveBeenCalledWith('m.container_id', 5);
    expect(query.select.mock.calls.flat()).toEqual(NAMED_COLUMNS);
  });
});
