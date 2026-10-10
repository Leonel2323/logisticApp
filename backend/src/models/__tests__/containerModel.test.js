jest.mock('../../config/db', () => {
  const db = jest.fn();
  db.transaction = jest.fn();
  return db;
});

const db = require('../../config/db');
const containerModel = require('../containerModel');
const { markProcessed: markProcessedSchema } = require('../../validations/containerValidation');

// Simule db(table).where().first() puis la transaction update + insert.
function mockMarkAsProcessed(container) {
  db.mockReturnValue({
    where: jest.fn().mockReturnThis(),
    first: jest.fn().mockResolvedValue(container),
  });

  const update = jest.fn().mockReturnValue({ returning: jest.fn().mockResolvedValue([{ ...container, is_processed: true }]) });
  const insert = jest.fn().mockResolvedValue([1]);
  const trx = jest.fn((table) =>
    table === 'container_movements' ? { insert } : { where: jest.fn().mockReturnValue({ update }) }
  );
  trx.fn = { now: jest.fn(() => 'NOW()') };
  db.transaction.mockImplementation((callback) => callback(trx));

  return { update, insert };
}

afterEach(() => {
  jest.clearAllMocks();
});

describe('markAsProcessed', () => {
  it('uses the current time by default', async () => {
    const { update, insert } = mockMarkAsProcessed({ id: 5, is_processed: false });

    await containerModel.markAsProcessed(5, { vehicle_id: 7 });

    expect(update).toHaveBeenCalledWith({ is_processed: true, departure_datetime: 'NOW()' });
    expect(insert).toHaveBeenCalledWith({
      container_id: 5,
      movement_type: 'IN',
      movement_datetime: 'NOW()',
      vehicle_id: 7,
      driver_id: null,
    });
  });

  it('uses processed_at when provided (historical import)', async () => {
    const { update, insert } = mockMarkAsProcessed({ id: 5, is_processed: false });

    await containerModel.markAsProcessed(5, { processed_at: '2026-04-01T08:30:00+01:00' });

    expect(update).toHaveBeenCalledWith({ is_processed: true, departure_datetime: '2026-04-01T08:30:00+01:00' });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ movement_datetime: '2026-04-01T08:30:00+01:00' })
    );
  });

  it('returns null when the container does not exist', async () => {
    mockMarkAsProcessed(undefined);

    await expect(containerModel.markAsProcessed(99)).resolves.toBeNull();
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it('refuses a container already processed', async () => {
    mockMarkAsProcessed({ id: 5, is_processed: true });

    await expect(containerModel.markAsProcessed(5)).rejects.toMatchObject({ status: 409 });
  });
});

describe('mark-processed API schema', () => {
  it('strips processed_at so the API cannot backdate a movement', () => {
    const { value } = markProcessedSchema.validate(
      { vehicle_id: 7, processed_at: '2020-01-01T00:00:00Z' },
      { stripUnknown: true }
    );

    expect(value).toEqual({ vehicle_id: 7 });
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
  ['where', 'whereNot', 'whereNull', 'select', 'count', 'orderBy', 'limit', 'offset', 'insert', 'update'].forEach((method) => {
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

describe('findAll', () => {
  it('applies the filters (is_processed false included) and paginates', async () => {
    const countQuery = chain({ first: { count: '41' } });
    const dataQuery = chain({ rows: [{ id: 1 }] });
    mockTables({ containers: [countQuery, dataQuery] });

    const result = await containerModel.findAll({ type: '20FT', state: 'VIDE', booking_id: 10, client_id: 5, is_processed: false, page: 2, limit: 20 });

    for (const query of [countQuery, dataQuery]) {
      expect(query.where).toHaveBeenCalledWith('type', '20FT');
      expect(query.where).toHaveBeenCalledWith('state', 'VIDE');
      expect(query.where).toHaveBeenCalledWith('booking_id', 10);
      expect(query.where).toHaveBeenCalledWith('client_id', 5);
      expect(query.where).toHaveBeenCalledWith('is_processed', false);
    }
    expect(dataQuery.offset).toHaveBeenCalledWith(20);
    expect(result).toEqual({ data: [{ id: 1 }], pagination: { page: 2, limit: 20, total: 41, totalPages: 3 } });
  });

  it('does not filter on is_processed when it is absent', async () => {
    const countQuery = chain({ first: { count: '0' } });
    mockTables({ containers: [countQuery, chain()] });

    const result = await containerModel.findAll();

    expect(countQuery.where).not.toHaveBeenCalled();
    expect(result.pagination).toEqual({ page: 1, limit: 20, total: 0, totalPages: 0 });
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
      container_movements: [movements],
    });

    await expect(containerModel.findById(5)).resolves.toEqual({
      id: 5,
      booking_id: null,
      client_id: 8,
      booking: null,
      client: { id: 8, name: 'CLIENT TEST' },
      movements: [{ id: 3 }],
    });
    expect(movements.orderBy).toHaveBeenCalledWith('movement_datetime', 'desc');
  });
});

describe('create — intégrité (unicité + FK vérifiées avant insertion)', () => {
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

  it('inserts once every check passes', async () => {
    const insert = chain({ rows: [{ id: 42, ...NEW_CONTAINER }] });
    mockTables({
      containers: [chain({ first: undefined }), insert],
      bookings: [chain({ first: { id: 10 } })],
      clients: [chain({ first: { id: 5 } })],
    });

    await expect(containerModel.create(NEW_CONTAINER)).resolves.toMatchObject({ id: 42 });
    expect(insert.insert).toHaveBeenCalledWith(NEW_CONTAINER);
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
  });

  it('returns the updated container, or null when it does not exist', async () => {
    mockTables({ containers: [chain({ rows: [{ id: 1, state: 'VIDE' }] }), chain({ rows: [] })] });

    await expect(containerModel.update(1, { state: 'VIDE' })).resolves.toEqual({ id: 1, state: 'VIDE' });
    await expect(containerModel.update(99, { state: 'VIDE' })).resolves.toBeNull();
  });
});

describe('remove', () => {
  it('returns null for an unknown container', async () => {
    mockTables({ containers: [chain({ first: undefined })] });

    await expect(containerModel.remove(99)).resolves.toBeNull();
  });

  it('refuses (409) a container with movements: the history must be kept', async () => {
    const del = chain();
    mockTables({ containers: [chain({ first: { id: 1 } }), del], container_movements: [chain({ first: { count: '1' } })] });

    await expect(containerModel.remove(1)).rejects.toMatchObject({
      status: 409,
      message: 'Impossible de supprimer un conteneur ayant des mouvements associés.',
    });
    expect(del.del).not.toHaveBeenCalled();
  });

  it('deletes a container without movements', async () => {
    const del = chain();
    mockTables({ containers: [chain({ first: { id: 1 } }), del], container_movements: [chain({ first: { count: '0' } })] });

    await expect(containerModel.remove(1)).resolves.toEqual({ id: 1 });
    expect(del.del).toHaveBeenCalled();
  });
});

describe('getMovements', () => {
  it('returns null for an unknown container, otherwise its movements', async () => {
    mockTables({ containers: [chain({ first: undefined })] });
    await expect(containerModel.getMovements(99)).resolves.toBeNull();

    mockTables({ containers: [chain({ first: { id: 1 } })], container_movements: [chain({ rows: [{ id: 3 }] })] });
    await expect(containerModel.getMovements(1)).resolves.toEqual([{ id: 3 }]);
  });
});
