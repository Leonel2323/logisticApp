jest.mock('../../config/db', () => {
  const db = jest.fn();
  db.transaction = jest.fn();
  db.raw = jest.fn((sql, bindings) => ({ sql, bindings }));
  return db;
});

jest.mock('../bookingModel', () => ({ findOne: jest.fn() }));
jest.mock('../containerLifecycleModel', () => ({
  recordArrival: jest.fn(),
  recordOut: jest.fn(),
  cancelProcessing: jest.fn(),
}));

const db = require('../../config/db');
const bookingModel = require('../bookingModel');
const lifecycle = require('../containerLifecycleModel');
const containerModel = require('../containerModel');

afterEach(() => {
  jest.clearAllMocks();
});

// Le détail (verrous, séquence, véhicule, mission) est testé dans containerLifecycleModel.test.js.
describe('markAsProcessed', () => {
  it('records the exit that ends the treatment, in the application by default', async () => {
    lifecycle.recordOut.mockResolvedValue({ id: 5 });

    await expect(containerModel.markAsProcessed(5, { vehicle_id: 7, driver_id: 8, user_id: 3 }, 'trx')).resolves.toEqual({ id: 5 });

    expect(lifecycle.recordOut).toHaveBeenCalledWith(
      5,
      { vehicle_id: 7, driver_id: 8, user_id: 3, occurred_at: undefined, processed: true, source: 'app' },
      'trx'
    );
  });

  it('is a historical import as soon as a date is given (not exposed by the API)', async () => {
    await containerModel.markAsProcessed(5, { processed_at: '2026-04-01T08:30:00+01:00' });

    expect(lifecycle.recordOut).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ occurred_at: '2026-04-01T08:30:00+01:00', source: 'import', processed: true }),
      null
    );
  });

  it('keeps the source it is given', async () => {
    await containerModel.markAsProcessed(5, { processed_at: '2026-04-01T08:30:00+01:00', source: 'migration' });
    expect(lifecycle.recordOut).toHaveBeenCalledWith(5, expect.objectContaining({ source: 'migration' }), null);
  });
});

describe('findByContainerNumbers', () => {
  it('fetches all the given container numbers in one query', async () => {
    const rows = [{ id: 1, container_number: 'TCNU00035' }];
    const query = { whereIn: jest.fn().mockReturnThis(), select: jest.fn().mockResolvedValue(rows) };
    db.mockReturnValue(query);

    const result = await containerModel.findByContainerNumbers(['TCNU00035', 'TCNU00036']);

    expect(db).toHaveBeenCalledWith('containers');
    expect(query.whereIn).toHaveBeenCalledWith('container_number', ['TCNU00035', 'TCNU00036']);
    expect(result).toEqual(rows);
  });

  it('does not query the database for an empty list', async () => {
    await expect(containerModel.findByContainerNumbers([])).resolves.toEqual([]);
    expect(db).not.toHaveBeenCalled();
  });
});

// Requête Knex simulée, chaînable et « thenable » ; first() renvoie `first`.
function chain({ rows = [], first } = {}) {
  const query = {};
  [
    'where', 'whereNot', 'whereNull', 'whereRaw', 'whereILike', 'orWhereILike', 'leftJoin', 'select', 'count',
    'orderBy', 'orderByRaw', 'limit', 'offset', 'insert', 'update',
  ].forEach((method) => {
    query[method] = jest.fn(() => query);
  });
  query.first = jest.fn().mockResolvedValue(first);
  query.returning = jest.fn().mockResolvedValue(rows);
  query.del = jest.fn().mockResolvedValue(1);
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

const NEW_CONTAINER = { container_number: 'TEST0000001', type: '40FT', state: 'PLEIN', booking_id: 10, client_id: 5 };

// Liste : conteneur (c) + numéro de booking (b) + client (cl), par jointures.
const LIST_TABLE = 'containers as c';
const MOVEMENTS_TABLE = 'container_movements as m';

describe('findAll', () => {
  it('applies the filters (is_processed false included) on the container columns and paginates', async () => {
    const countQuery = chain({ first: { count: '41' } });
    const dataQuery = chain({ rows: [{ id: 1 }] });
    mockTables({ [LIST_TABLE]: [countQuery, dataQuery] });

    const result = await containerModel.findAll({ type: '20FT', state: 'VIDE', booking_id: 10, client_id: 5, is_processed: false, page: 2, limit: 20 });

    for (const query of [countQuery, dataQuery]) {
      expect(query.where).toHaveBeenCalledWith('c.type', '20FT');
      expect(query.where).toHaveBeenCalledWith('c.state', 'VIDE');
      expect(query.where).toHaveBeenCalledWith('c.booking_id', 10);
      // Client du conteneur, sinon celui de son booking (cas courant : pas de client propre).
      expect(query.whereRaw).toHaveBeenCalledWith('COALESCE(c.client_id, b.client_id) = ?', [5]);
      expect(query.where).toHaveBeenCalledWith('c.is_processed', false);
    }
    expect(dataQuery.offset).toHaveBeenCalledWith(20);
    expect(result).toEqual({ data: [{ id: 1 }], pagination: { page: 2, limit: 20, total: 41, totalPages: 3 } });
  });

  it('filters on the category', async () => {
    const countQuery = chain({ first: { count: '0' } });
    const dataQuery = chain();
    mockTables({ [LIST_TABLE]: [countQuery, dataQuery] });

    await containerModel.findAll({ category: 'reefer' });

    expect(countQuery.where).toHaveBeenCalledWith('c.category', 'reefer');
    expect(dataQuery.where).toHaveBeenCalledWith('c.category', 'reefer');
  });

  it('filters on the lifecycle status', async () => {
    const countQuery = chain({ first: { count: '0' } });
    const dataQuery = chain();
    mockTables({ [LIST_TABLE]: [countQuery, dataQuery] });

    await containerModel.findAll({ status: 'en_cours' });

    expect(countQuery.where).toHaveBeenCalledWith('c.status', 'en_cours');
    expect(dataQuery.where).toHaveBeenCalledWith('c.status', 'en_cours');
  });

  it('filters on the last movement (IN: on the yard, OUT: out)', async () => {
    const countQuery = chain({ first: { count: '0' } });
    const dataQuery = chain();
    mockTables({ [LIST_TABLE]: [countQuery, dataQuery] });

    await containerModel.findAll({ movement: 'OUT' });

    expect(countQuery.where).toHaveBeenCalledWith('c.last_movement_type', 'OUT');
    expect(dataQuery.where).toHaveBeenCalledWith('c.last_movement_type', 'OUT');
  });

  it('does not filter on is_processed when it is absent, and shows 10 rows by default', async () => {
    const countQuery = chain({ first: { count: '0' } });
    const dataQuery = chain();
    mockTables({ [LIST_TABLE]: [countQuery, dataQuery] });

    const result = await containerModel.findAll();

    expect(countQuery.where).not.toHaveBeenCalled();
    expect(dataQuery.limit).toHaveBeenCalledWith(10);
    expect(result.pagination).toEqual({ page: 1, limit: 10, total: 0, totalPages: 0 });
  });

  it('adds the booking number and the client name, never a whole joined row', async () => {
    const dataQuery = chain();
    mockTables({ [LIST_TABLE]: [chain({ first: { count: '0' } }), dataQuery] });

    await containerModel.findAll();

    expect(dataQuery.leftJoin).toHaveBeenCalledWith('bookings as b', 'b.id', 'c.booking_id');
    expect(dataQuery.leftJoin).toHaveBeenCalledWith('clients as cl', 'cl.id', 'c.client_id');
    expect(dataQuery.leftJoin).toHaveBeenCalledWith('clients as bcl', 'bcl.id', 'b.client_id');
    expect(dataQuery.leftJoin).toHaveBeenCalledWith('clients as dcl', 'dcl.id', 'c.consignee_client_id');
    expect(dataQuery.select).toHaveBeenCalledWith(
      'c.*',
      'b.booking_number',
      'b.deleted_at as booking_deleted_at',
      'cl.name as client_name',
      'cl.code as client_code',
      'b.client_id as booking_client_id',
      'bcl.name as booking_client_name',
      'dcl.name as consignee_name',
      'dcl.code as consignee_code',
      // L'arrivée créée avec le conteneur ne compte pas : seule une sortie (rang > 1) fait un historique.
      { sql: 'EXISTS (SELECT 1 FROM container_movements m WHERE m.container_id = c.id AND m.seq > 1) AS has_movements', bindings: undefined },
      // Date du dernier mouvement actif, pour la colonne « Mouvement ».
      {
        sql: '(SELECT max(m.movement_datetime) FROM container_movements m WHERE m.container_id = c.id AND m.cancelled_at IS NULL) AS last_movement_at',
        bindings: undefined,
      }
    );
  });

  it('sorts the most recent first, with the id as a tie-breaker (stable pages)', async () => {
    const dataQuery = chain();
    mockTables({ [LIST_TABLE]: [chain({ first: { count: '0' } }), dataQuery] });

    await containerModel.findAll();

    expect(dataQuery.orderByRaw).toHaveBeenCalledWith('c.created_at DESC NULLS LAST, c.id DESC');
  });

  it('searches the container number, the merchandise and the booking number, LIKE wildcards escaped', async () => {
    const countQuery = chain({ first: { count: '0' } });
    const dataQuery = chain();
    mockTables({ [LIST_TABLE]: [countQuery, dataQuery] });

    await containerModel.findAll({ search: '50%_x' });

    for (const query of [countQuery, dataQuery]) {
      const group = query.where.mock.calls.map(([arg]) => arg).find((arg) => typeof arg === 'function');
      expect(group).toBeInstanceOf(Function);
      const inner = chain();
      group(inner);
      expect(inner.whereILike).toHaveBeenCalledWith('c.container_number', '%50\\%\\_x%');
      expect(inner.orWhereILike).toHaveBeenCalledWith('c.merchandise', '%50\\%\\_x%');
      expect(inner.orWhereILike).toHaveBeenCalledWith('b.booking_number', '%50\\%\\_x%');
    }
  });
});

describe('findById', () => {
  it('returns null for an unknown container', async () => {
    mockTables({ containers: [chain({ first: undefined })] });

    await expect(containerModel.findById(99)).resolves.toBeNull();
  });

  it('loads the client and the movements, most recent first', async () => {
    const movements = chain({ rows: [{ id: 3 }] });
    mockTables({
      containers: [chain({ first: { id: 5, booking_id: null, client_id: 8 } })],
      clients: [chain({ first: { id: 8, name: 'CLIENT TEST' } })],
      [MOVEMENTS_TABLE]: [movements],
    });

    await expect(containerModel.findById(5)).resolves.toEqual({
      id: 5,
      booking_id: null,
      client_id: 8,
      booking: null,
      client: { id: 8, name: 'CLIENT TEST' },
      consignee: null,
      movements: [{ id: 3, driver_name: null }],
      dwell: null,
    });
    expect(movements.where).toHaveBeenCalledWith('m.container_id', 5);
    expect(movements.orderBy).toHaveBeenCalledWith([
      { column: 'm.movement_datetime', order: 'desc' },
      { column: 'm.id', order: 'desc' },
    ]);
  });

  it('measures the stay on the yard from its active movements (first IN to last OUT)', async () => {
    mockTables({
      containers: [chain({ first: { id: 5, booking_id: null, client_id: null, is_processed: true } })],
      [MOVEMENTS_TABLE]: [
        chain({
          rows: [
            { id: 2, seq: 2, movement_type: 'OUT', movement_datetime: '2026-10-03T08:00:00Z', cancelled_at: null, source: 'app' },
            { id: 1, seq: 1, movement_type: 'IN', movement_datetime: '2026-10-01T08:00:00Z', cancelled_at: null, source: 'app' },
          ],
        }),
      ],
    });

    const container = await containerModel.findById(5);

    expect(container.dwell).toEqual({
      started_at: '2026-10-01T08:00:00Z',
      ended_at: '2026-10-03T08:00:00Z',
      minutes: 2880,
      state: 'final',
      reconstructed: false,
    });
  });

  it('loads the active booking (status, client) without embedding all its containers', async () => {
    bookingModel.findOne.mockResolvedValue({ id: 10, booking_number: 'BK0001', status: 'en_cours', deleted_at: null });
    mockTables({
      containers: [chain({ first: { id: 5, booking_id: 10, client_id: null } })],
      [MOVEMENTS_TABLE]: [chain()],
    });

    const container = await containerModel.findById(5);

    expect(bookingModel.findOne).toHaveBeenCalledWith(10);
    expect(container.booking).toEqual({ id: 10, booking_number: 'BK0001', status: 'en_cours', deleted_at: null });
    expect(container.booking).not.toHaveProperty('containers');
  });

  it('still names a deleted booking, flagged by deleted_at', async () => {
    bookingModel.findOne.mockResolvedValue(undefined);
    const deleted = { id: 10, booking_number: 'BK0001', shipping_company: 'MSC', deleted_at: '2026-10-01T10:00:00.000Z' };
    const bookings = chain({ first: deleted });
    mockTables({
      containers: [chain({ first: { id: 5, booking_id: 10, client_id: null } })],
      bookings: [bookings],
      [MOVEMENTS_TABLE]: [chain()],
    });

    const container = await containerModel.findById(5);

    expect(bookings.select).toHaveBeenCalledWith('id', 'booking_number', 'shipping_company', 'deleted_at');
    expect(container.booking).toEqual(deleted);
  });

  it('names the vehicle, the driver and the users of each movement, never a password hash', async () => {
    const movements = chain({
      rows: [
        { id: 3, vehicle_plate: 'LT123AB', driver_first_name: 'Paul', driver_last_name: 'Ngono', user_full_name: 'Awa Opératrice' },
        { id: 2, driver_first_name: null, driver_last_name: 'Ekane' },
      ],
    });
    mockTables({ containers: [chain({ first: { id: 5, booking_id: null, client_id: null } })], [MOVEMENTS_TABLE]: [movements] });

    const container = await containerModel.findById(5);

    expect(movements.leftJoin).toHaveBeenCalledWith('vehicles as v', 'v.id', 'm.vehicle_id');
    expect(movements.leftJoin).toHaveBeenCalledWith('drivers as d', 'd.id', 'm.driver_id');
    expect(movements.leftJoin).toHaveBeenCalledWith('users as u', 'u.id', 'm.user_id');
    expect(movements.leftJoin).toHaveBeenCalledWith('users as cu', 'cu.id', 'm.cancelled_by');
    expect(movements.select.mock.calls.flat()).toEqual([
      'm.*',
      'v.plate_number as vehicle_plate',
      'd.first_name as driver_first_name',
      'd.last_name as driver_last_name',
      'u.full_name as user_full_name',
      'cu.full_name as cancelled_by_full_name',
    ]);
    expect(container.movements).toEqual([
      { id: 3, vehicle_plate: 'LT123AB', user_full_name: 'Awa Opératrice', driver_name: 'Paul Ngono' },
      { id: 2, driver_name: 'Ekane' },
    ]);
  });
});

describe('create — intégrité (unicité + FK vérifiées avant insertion)', () => {
  // Sans transaction de l'appelant, le modèle en ouvre une : le conteneur et son arrivée vont ensemble.
  let trx;
  beforeEach(() => {
    trx = jest.fn((...args) => db(...args));
    db.transaction.mockImplementation((callback) => callback(trx));
  });

  it('refuses a container number already used (409)', async () => {
    const insert = chain();
    mockTables({ containers: [chain({ first: { id: 1 } }), insert] });

    await expect(containerModel.create(NEW_CONTAINER)).rejects.toMatchObject({
      status: 409,
      message: 'Le numéro de conteneur "TEST0000001" est déjà utilisé.',
    });
    expect(insert.insert).not.toHaveBeenCalled();
  });

  it('refuses an unknown or deleted booking (404)', async () => {
    const bookings = chain({ first: undefined });
    mockTables({ containers: [chain({ first: undefined })], bookings: [bookings] });

    await expect(containerModel.create(NEW_CONTAINER)).rejects.toMatchObject({ status: 404, message: "Le booking #10 n'existe pas." });
    expect(bookings.whereNull).toHaveBeenCalledWith('deleted_at');
  });

  it('refuses an unknown client (404)', async () => {
    mockTables({
      containers: [chain({ first: undefined })],
      bookings: [chain({ first: { id: 10 } })],
      clients: [chain({ first: undefined })],
    });

    await expect(containerModel.create(NEW_CONTAINER)).rejects.toMatchObject({ status: 404, message: "Le client #5 n'existe pas." });
  });

  it('refuses an unknown consignee client (404), naming its role', async () => {
    const insert = chain();
    mockTables({
      containers: [chain({ first: undefined }), insert],
      bookings: [chain({ first: { id: 10 } })],
      clients: [chain({ first: { id: 5 } }), chain({ first: undefined })],
    });

    await expect(containerModel.create({ ...NEW_CONTAINER, consignee_client_id: 9 })).rejects.toMatchObject({
      status: 404,
      message: "Le client destinataire #9 n'existe pas.",
    });
    expect(insert.insert).not.toHaveBeenCalled();
  });

  it('records the consignee next to the sender once both exist', async () => {
    const insert = chain({ rows: [{ id: 43 }] });
    mockTables({
      containers: [chain({ first: undefined }), insert],
      bookings: [chain({ first: { id: 10 } })],
      clients: [chain({ first: { id: 5 } }), chain({ first: { id: 9 } })],
    });

    await containerModel.create({ ...NEW_CONTAINER, consignee_client_id: 9 });

    expect(insert.insert).toHaveBeenCalledWith({ ...NEW_CONTAINER, consignee_client_id: 9, arrival_datetime: expect.any(Date) });
  });

  it('inserts once every check passes', async () => {
    const insert = chain({ rows: [{ id: 42, ...NEW_CONTAINER }] });
    mockTables({
      containers: [chain({ first: undefined }), insert],
      bookings: [chain({ first: { id: 10 } })],
      clients: [chain({ first: { id: 5 } })],
    });

    await expect(containerModel.create(NEW_CONTAINER)).resolves.toMatchObject({ id: 42 });
    expect(insert.insert).toHaveBeenCalledWith({ ...NEW_CONTAINER, arrival_datetime: expect.any(Date) });
  });

  it('writes the arrival (IN) with the container, in the same transaction, at the arrival time', async () => {
    const insert = chain({ rows: [{ id: 42, ...NEW_CONTAINER }] });
    mockTables({
      containers: [chain({ first: undefined }), insert],
      bookings: [chain({ first: { id: 10 } })],
      clients: [chain({ first: { id: 5 } })],
    });
    const before = Date.now();

    await containerModel.create({ ...NEW_CONTAINER, created_by: 3 });

    expect(db.transaction).toHaveBeenCalledTimes(1);
    const [arrivalCall] = lifecycle.recordArrival.mock.calls;
    expect(arrivalCall[0]).toBe(trx);
    expect(arrivalCall[1]).toMatchObject({ id: 42 });
    expect(arrivalCall[2]).toMatchObject({ userId: 3, source: 'app' });
    // Par défaut, l'arrivée est maintenant : la même date pour le conteneur et pour le mouvement.
    expect(arrivalCall[2].at.getTime()).toBeGreaterThanOrEqual(before);
    expect(insert.insert.mock.calls[0][0].arrival_datetime).toBe(arrivalCall[2].at);
  });

  it('uses the arrival date it is given, for the container and for the movement', async () => {
    const insert = chain({ rows: [{ id: 42 }] });
    mockTables({
      containers: [chain({ first: undefined }), insert],
      bookings: [chain({ first: { id: 10 } })],
      clients: [chain({ first: { id: 5 } })],
    });

    await containerModel.create({ ...NEW_CONTAINER, arrival_datetime: '2026-10-01T08:00:00.000Z' });

    expect(insert.insert).toHaveBeenCalledWith({ ...NEW_CONTAINER, arrival_datetime: '2026-10-01T08:00:00.000Z' });
    expect(lifecycle.recordArrival.mock.calls[0][2].at).toBe('2026-10-01T08:00:00.000Z');
  });

  it('records an imported container as such', async () => {
    mockTables({
      containers: [chain({ first: undefined }), chain({ rows: [{ id: 42 }] })],
      bookings: [chain({ first: { id: 10 } })],
      clients: [chain({ first: { id: 5 } })],
    });

    await containerModel.create(NEW_CONTAINER, db, { source: 'import' });
    // db est la connexion : une transaction propre est ouverte, l'origine est transmise.
    expect(lifecycle.recordArrival.mock.calls[0][2]).toMatchObject({ source: 'import' });
  });

  it('never lets an entry choose the lifecycle: a container is born « en attente »', async () => {
    const insert = chain({ rows: [{ id: 42 }] });
    mockTables({
      containers: [chain({ first: undefined }), insert],
      bookings: [chain({ first: { id: 10 } })],
      clients: [chain({ first: { id: 5 } })],
    });

    await containerModel.create({ ...NEW_CONTAINER, status: 'traite', is_processed: true, last_movement_type: 'OUT', departure_datetime: '2026-10-01' });

    const inserted = insert.insert.mock.calls[0][0];
    expect(inserted).not.toHaveProperty('status');
    expect(inserted).not.toHaveProperty('is_processed');
    expect(inserted).not.toHaveProperty('last_movement_type');
    expect(inserted).not.toHaveProperty('departure_datetime');
  });

  it('joins the transaction of the caller (audit) without opening another', async () => {
    mockTables({
      containers: [chain({ first: undefined }), chain({ rows: [{ id: 42 }] })],
      bookings: [chain({ first: { id: 10 } })],
      clients: [chain({ first: { id: 5 } })],
    });
    const callerTrx = jest.fn((...args) => db(...args));

    await containerModel.create(NEW_CONTAINER, callerTrx);

    expect(db.transaction).not.toHaveBeenCalled();
    expect(lifecycle.recordArrival.mock.calls[0][0]).toBe(callerTrx);
  });

  it('normalizes the number (upper case, no space nor dash) before the uniqueness check and the insert', async () => {
    const lookup = chain({ first: undefined });
    const insert = chain({ rows: [{ id: 42 }] });
    mockTables({
      containers: [lookup, insert],
      bookings: [chain({ first: { id: 10 } })],
      clients: [chain({ first: { id: 5 } })],
    });

    await containerModel.create({ ...NEW_CONTAINER, container_number: ' test-000 0001 ' });

    expect(lookup.where).toHaveBeenCalledWith({ container_number: 'TEST0000001' });
    expect(insert.insert).toHaveBeenCalledWith({ ...NEW_CONTAINER, arrival_datetime: expect.any(Date) });
  });
});

describe('update', () => {
  it('refuses a number used by another container (409), excluding itself', async () => {
    const lookup = chain({ first: { id: 2 } });
    mockTables({ containers: [lookup] });

    await expect(containerModel.update(1, { container_number: 'TEST0000001' })).rejects.toMatchObject({ status: 409 });
    expect(lookup.whereNot).toHaveBeenCalledWith({ id: 1 });
  });

  it('refuses moving the container to an unknown booking or client (404)', async () => {
    mockTables({ bookings: [chain({ first: undefined })] });
    await expect(containerModel.update(1, { booking_id: 99 })).rejects.toMatchObject({ status: 404 });

    mockTables({ clients: [chain({ first: undefined })] });
    await expect(containerModel.update(1, { client_id: 99 })).rejects.toMatchObject({ status: 404 });

    mockTables({ clients: [chain({ first: undefined })] });
    await expect(containerModel.update(1, { consignee_client_id: 99 })).rejects.toMatchObject({
      status: 404,
      message: "Le client destinataire #99 n'existe pas.",
    });
  });

  it('returns the updated container, or null when it does not exist', async () => {
    mockTables({ containers: [chain({ rows: [{ id: 1, state: 'VIDE' }] }), chain({ rows: [] })] });

    await expect(containerModel.update(1, { state: 'VIDE' })).resolves.toEqual({ id: 1, state: 'VIDE' });
    await expect(containerModel.update(99, { state: 'VIDE' })).resolves.toBeNull();
  });

  it('never changes the lifecycle through an update: only the movements do', async () => {
    const update = chain({ rows: [{ id: 1 }] });
    mockTables({ containers: [update] });

    await containerModel.update(1, { merchandise: 'Café', status: 'traite', is_processed: true, last_movement_type: 'OUT', departure_datetime: '2026-10-01' });

    expect(update.update).toHaveBeenCalledWith({ merchandise: 'Café' });
  });

  it('normalizes a new number before the uniqueness check and the update', async () => {
    const lookup = chain({ first: undefined });
    const write = chain({ rows: [{ id: 1, container_number: 'MSCU1234567' }] });
    mockTables({ containers: [lookup, write] });

    await containerModel.update(1, { container_number: 'mscu 123456-7' });

    expect(lookup.where).toHaveBeenCalledWith({ container_number: 'MSCU1234567' });
    expect(write.update).toHaveBeenCalledWith({ container_number: 'MSCU1234567' });
  });
});

describe('remove', () => {
  // Sans transaction de l'appelant, le modèle en ouvre une (le conteneur et son arrivée partent ensemble).
  let trx;
  beforeEach(() => {
    trx = jest.fn((...args) => db(...args));
    trx.raw = jest.fn().mockResolvedValue({});
    db.transaction.mockImplementation((callback) => callback(trx));
  });

  // containers : lecture verrouillée puis suppression ; container_movements : décompte au-delà de
  // l'arrivée, puis suppression de l'arrivée ; sales : décompte.
  function scenario({ container = { id: 1 }, beyondArrival = '0', sales = '0', files = '0' } = {}) {
    const lookup = chain({ first: container });
    lookup.forUpdate = jest.fn(() => lookup);
    const del = chain();
    const counter = chain({ first: { count: beyondArrival } });
    const arrival = chain();
    mockTables({
      containers: [lookup, del],
      container_movements: [counter, arrival],
      sales: [chain({ first: { count: sales } })],
      billing_file_containers: [chain({ first: { count: files } })],
    });
    return { lookup, del, counter, arrival };
  }

  it('returns null for an unknown container', async () => {
    const { lookup } = scenario({ container: null });

    await expect(containerModel.remove(99)).resolves.toBeNull();
    expect(lookup.forUpdate).toHaveBeenCalled();
  });

  it('locks the container first, so no exit can be recorded while it is deleted', async () => {
    const { lookup } = scenario();

    await containerModel.remove(1);

    expect(lookup.where).toHaveBeenCalledWith({ id: 1 });
    expect(lookup.forUpdate).toHaveBeenCalled();
    expect(db.transaction).toHaveBeenCalledTimes(1);
  });

  it('refuses (409) a container with a history beyond its arrival: the history must be kept', async () => {
    const { del, counter, arrival } = scenario({ beyondArrival: '1' });

    await expect(containerModel.remove(1)).rejects.toMatchObject({
      status: 409,
      message: 'Impossible de supprimer un conteneur ayant des mouvements associés.',
    });
    expect(counter.where).toHaveBeenCalledWith('seq', '>', 1);
    expect(del.del).not.toHaveBeenCalled();
    expect(arrival.del).not.toHaveBeenCalled();
    expect(trx.raw).not.toHaveBeenCalled();
  });

  it('refuses (409) a container linked to a sale, before the database does', async () => {
    const { del, arrival } = scenario({ sales: '2' });

    await expect(containerModel.remove(1)).rejects.toMatchObject({
      status: 409,
      message: 'Impossible de supprimer un conteneur lié à une vente.',
    });
    expect(del.del).not.toHaveBeenCalled();
    expect(arrival.del).not.toHaveBeenCalled();
  });

  it('refuses (409) a container listed in a billing file, even a cancelled one', async () => {
    const { del, arrival } = scenario({ files: '1' });

    await expect(containerModel.remove(1)).rejects.toMatchObject({
      status: 409,
      message: 'Impossible de supprimer un conteneur rattaché à un dossier de facturation.',
    });
    expect(del.del).not.toHaveBeenCalled();
    expect(arrival.del).not.toHaveBeenCalled();
  });

  it('deletes a container that never moved, with its arrival, lifting the append-only guard for this transaction only', async () => {
    const { del, arrival } = scenario();

    await expect(containerModel.remove(1)).resolves.toEqual({ id: 1 });

    // « true » : la levée de la protection est limitée à la transaction.
    expect(trx.raw).toHaveBeenCalledWith("SELECT set_config('sobro.allow_history_reset', 'on', true)");
    expect(arrival.where).toHaveBeenCalledWith({ container_id: 1 });
    expect(arrival.del).toHaveBeenCalled();
    expect(del.del).toHaveBeenCalled();
    // L'arrivée part avant le conteneur (clé étrangère), après la levée de la protection.
    expect(trx.raw.mock.invocationCallOrder[0]).toBeLessThan(arrival.del.mock.invocationCallOrder[0]);
    expect(arrival.del.mock.invocationCallOrder[0]).toBeLessThan(del.del.mock.invocationCallOrder[0]);
  });

  it('joins the transaction of the caller (audit) without opening another', async () => {
    scenario();
    const callerTrx = jest.fn((...args) => db(...args));
    callerTrx.raw = jest.fn().mockResolvedValue({});

    await containerModel.remove(1, callerTrx);

    expect(db.transaction).not.toHaveBeenCalled();
    expect(callerTrx.raw).toHaveBeenCalled();
  });
});

describe('getMovements', () => {
  it('returns null for an unknown container, otherwise its movements', async () => {
    mockTables({ containers: [chain({ first: undefined })] });
    await expect(containerModel.getMovements(99)).resolves.toBeNull();

    const movements = chain({ rows: [{ id: 3, driver_first_name: 'Paul', driver_last_name: 'Ngono' }] });
    mockTables({ containers: [chain({ first: { id: 1 } })], [MOVEMENTS_TABLE]: [movements] });
    await expect(containerModel.getMovements(1)).resolves.toEqual([{ id: 3, driver_name: 'Paul Ngono' }]);
    expect(movements.where).toHaveBeenCalledWith('m.container_id', 1);
  });
});

describe('lockById', () => {
  it('reads the container with a row lock (FOR UPDATE) inside the transaction', async () => {
    const query = chain({ first: { id: 5 } });
    query.forUpdate = jest.fn(() => query);
    const trx = jest.fn(() => query);

    await expect(containerModel.lockById(5, trx)).resolves.toEqual({ id: 5 });
    expect(trx).toHaveBeenCalledWith('containers');
    expect(query.where).toHaveBeenCalledWith({ id: 5 });
    expect(query.forUpdate).toHaveBeenCalled();
  });
});

describe('cancelProcessing', () => {
  it('cancels the last exit through the lifecycle, in the transaction of the caller', async () => {
    lifecycle.cancelProcessing.mockResolvedValue({ id: 5, cancelled_movement_id: 31 });

    await expect(containerModel.cancelProcessing(5, { reason: 'Erreur', userId: 2 }, 'trx')).resolves.toEqual({ id: 5, cancelled_movement_id: 31 });
    expect(lifecycle.cancelProcessing).toHaveBeenCalledWith(5, { reason: 'Erreur', userId: 2 }, 'trx');
  });
});
