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
    expect(Object.keys(containerMovementModel).sort()).toEqual(['findAll', 'findByContainerId', 'findById', 'findMission', 'findParties']);
  });
});

describe('findParties — véhicule et chauffeur du mouvement, pour son rapport', () => {
  it('names the vehicle (trailer, type) and the driver (phone in full, licence), never more', async () => {
    const query = chain({
      first: {
        vehicle_id: 7,
        plate_number: 'TRSRLT0018',
        trailer_plate_number: 'SRCE0122',
        vehicle_type: 'TRACTEUR_SEMI',
        driver_id: 12,
        first_name: 'Jean',
        last_name: 'Mbarga',
        phone: '+237699001122',
        permit_number: 'CM-PL-001',
      },
    });
    mockTables({ [TABLE]: [query] });

    await expect(containerMovementModel.findParties(31)).resolves.toEqual({
      vehicle: { id: 7, plate_number: 'TRSRLT0018', trailer_plate_number: 'SRCE0122', type: 'TRACTEUR_SEMI' },
      driver: { id: 12, name: 'Jean Mbarga', phone: '+237699001122', permit_number: 'CM-PL-001' },
    });
    expect(query.where).toHaveBeenCalledWith('m.id', 31);
    expect(query.leftJoin).toHaveBeenCalledWith('vehicles as v', 'v.id', 'm.vehicle_id');
    expect(query.leftJoin).toHaveBeenCalledWith('drivers as d', 'd.id', 'm.driver_id');
  });

  it('returns no vehicle nor driver when the movement has none (or does not exist)', async () => {
    mockTables({ [TABLE]: [chain({ first: { vehicle_id: null, driver_id: null } })] });
    await expect(containerMovementModel.findParties(31)).resolves.toEqual({ vehicle: null, driver: null });

    mockTables({ [TABLE]: [chain({ first: undefined })] });
    await expect(containerMovementModel.findParties(99)).resolves.toEqual({ vehicle: null, driver: null });
  });
});

describe('findMission — mission du véhicule ouverte par le mouvement', () => {
  it('returns its dates and who ended it, with its state', async () => {
    const query = chain({ first: { id: 4, started_at: '2026-10-19T09:00:00Z', ended_at: '2026-10-20T10:00:00Z', cancelled_at: null, ended_by_full_name: 'Alice Admin' } });
    mockTables({ 'vehicle_missions as vm': [query] });

    await expect(containerMovementModel.findMission(31)).resolves.toEqual({
      id: 4,
      started_at: '2026-10-19T09:00:00Z',
      ended_at: '2026-10-20T10:00:00Z',
      cancelled_at: null,
      ended_by_full_name: 'Alice Admin',
      state: 'ended',
    });
    expect(query.where).toHaveBeenCalledWith('vm.movement_id', 31);
    expect(query.leftJoin).toHaveBeenCalledWith('users as u', 'u.id', 'vm.ended_by');
  });

  it('says whether the mission is open or cancelled, null without mission', async () => {
    mockTables({ 'vehicle_missions as vm': [chain({ first: { id: 4, ended_at: null, cancelled_at: null } })] });
    await expect(containerMovementModel.findMission(31)).resolves.toMatchObject({ state: 'open' });

    mockTables({ 'vehicle_missions as vm': [chain({ first: { id: 4, ended_at: null, cancelled_at: '2026-10-20T10:00:00Z' } })] });
    await expect(containerMovementModel.findMission(31)).resolves.toMatchObject({ state: 'cancelled' });

    mockTables({ 'vehicle_missions as vm': [chain({ first: undefined })] });
    await expect(containerMovementModel.findMission(31)).resolves.toBeNull();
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
