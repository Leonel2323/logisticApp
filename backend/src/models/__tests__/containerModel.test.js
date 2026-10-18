jest.mock('../../config/db', () => {
  const db = jest.fn();
  db.transaction = jest.fn();
  db.raw = jest.fn((sql, bindings) => ({ sql, bindings }));
  return db;
});

jest.mock('../bookingModel', () => ({ findOne: jest.fn() }));

const db = require('../../config/db');
const bookingModel = require('../bookingModel');
const containerModel = require('../containerModel');
const { markProcessed: markProcessedSchema } = require('../../validations/containerValidation');

// Simule, dans la transaction : lecture du conteneur, mise à jour conditionnelle
// (seulement s'il n'est pas encore traité), puis insertion du mouvement IN.
// refs : lignes renvoyées pour les véhicules / chauffeurs cherchés ({ vehicles: undefined } = introuvable).
// Lecture simple (where … [whereNull …] first) qui renvoie row.
function activeLookup(row) {
  const lookup = { whereNull: jest.fn(), forUpdate: jest.fn(), first: jest.fn().mockResolvedValue(row) };
  lookup.whereNull.mockReturnValue(lookup);
  lookup.forUpdate.mockReturnValue(lookup);
  return lookup;
}

// refs.vehicles : véhicule trouvé (ligne verrouillée) ; sans refs.vehicles, aucun véhicule n'est cherché
// par ces tests (vehicle_id absent) — sauf ceux qui en donnent un.
function mockMarkAsProcessed(container, { updatedRows, refs = {} } = {}) {
  const rows = updatedRows ?? (container ? [{ ...container, is_processed: true }] : []);
  const update = jest.fn().mockReturnValue({ returning: jest.fn().mockResolvedValue(rows) });
  const insert = jest.fn(() => ({ returning: jest.fn().mockResolvedValue([{ id: 90, movement_datetime: 'NOW()' }]) }));
  const missionInsert = jest.fn().mockResolvedValue([1]);
  const vehicleStatus = jest.fn().mockResolvedValue(1);
  const conditionalWhere = jest.fn().mockReturnValue({ update });
  const lookups = {};
  const trx = jest.fn((table) => {
    if (table === 'container_movements') return { insert };
    if (table === 'vehicle_missions') return { insert: missionInsert };
    if (Object.prototype.hasOwnProperty.call(refs, table)) {
      // Une seule recherche par table ; une fois la ligne lue, where(…) sert la mise à jour du statut.
      lookups[table] ??= activeLookup(refs[table]);
      const lookup = lookups[table];
      return { where: jest.fn(() => (lookup.first.mock.calls.length > 0 ? { update: vehicleStatus } : lookup)) };
    }
    return {
      where: jest.fn((criteria) =>
        'is_processed' in criteria ? conditionalWhere(criteria) : activeLookup(container)
      ),
    };
  });
  trx.fn = { now: jest.fn(() => 'NOW()') };
  db.transaction.mockImplementation((callback) => callback(trx));

  return { update, insert, missionInsert, vehicleStatus, trx, conditionalWhere, lookups };
}

const VEHICLE = { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'disponible', driver_id: null };

afterEach(() => {
  jest.clearAllMocks();
});

describe('markAsProcessed', () => {
  it('uses the current time by default', async () => {
    const { update, insert } = mockMarkAsProcessed({ id: 5, is_processed: false }, { refs: { vehicles: VEHICLE } });

    await containerModel.markAsProcessed(5, { vehicle_id: 7 });

    expect(update).toHaveBeenCalledWith({ is_processed: true, departure_datetime: 'NOW()' });
    expect(insert).toHaveBeenCalledWith({
      container_id: 5,
      movement_type: 'IN',
      movement_datetime: 'NOW()',
      vehicle_id: 7,
      driver_id: null,
      user_id: null,
    });
  });

  it('records who processed the container on the movement', async () => {
    const { insert } = mockMarkAsProcessed({ id: 5, is_processed: false });

    await containerModel.markAsProcessed(5, { user_id: 7 });

    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ user_id: 7 }));
  });

  it('uses processed_at when provided (historical import)', async () => {
    const { update, insert } = mockMarkAsProcessed({ id: 5, is_processed: false });

    await containerModel.markAsProcessed(5, { processed_at: '2026-04-01T08:30:00+01:00' });

    expect(update).toHaveBeenCalledWith({ is_processed: true, departure_datetime: '2026-04-01T08:30:00+01:00' });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ movement_datetime: '2026-04-01T08:30:00+01:00' })
    );
  });

  it('returns null when the container does not exist, without writing', async () => {
    const { update, insert } = mockMarkAsProcessed(undefined);

    await expect(containerModel.markAsProcessed(99)).resolves.toBeNull();
    expect(update).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('only updates a container still unprocessed (guard against two simultaneous requests)', async () => {
    const { conditionalWhere } = mockMarkAsProcessed({ id: 5, is_processed: false });

    await containerModel.markAsProcessed(5);

    expect(conditionalWhere).toHaveBeenCalledWith({ id: 5, is_processed: false });
  });

  it('refuses (409) without creating a movement when another request processed it first', async () => {
    // Lu non traité, mais la mise à jour conditionnelle ne trouve plus de ligne.
    const { insert } = mockMarkAsProcessed({ id: 5, is_processed: false }, { updatedRows: [] });

    await expect(containerModel.markAsProcessed(5)).rejects.toMatchObject({
      status: 409,
      message: 'Ce conteneur est déjà marqué comme traité.',
    });
    expect(insert).not.toHaveBeenCalled();
  });

  it('runs inside the caller transaction when one is given (audit), without opening another', async () => {
    const { trx, insert } = mockMarkAsProcessed({ id: 5, is_processed: false });

    await containerModel.markAsProcessed(5, {}, trx);

    expect(db.transaction).not.toHaveBeenCalled();
    expect(insert).toHaveBeenCalled();
  });

  it('refuses a container already processed', async () => {
    mockMarkAsProcessed({ id: 5, is_processed: true });

    await expect(containerModel.markAsProcessed(5)).rejects.toMatchObject({ status: 409 });
  });

  it('refuses (404) an unknown vehicle, without writing', async () => {
    const { update, insert } = mockMarkAsProcessed({ id: 5, is_processed: false }, { refs: { vehicles: undefined } });

    await expect(containerModel.markAsProcessed(5, { vehicle_id: 77 })).rejects.toMatchObject({
      status: 404,
      message: "Le véhicule #77 n'existe pas.",
    });
    expect(update).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('refuses (404) a deleted vehicle: only active vehicles can be used', async () => {
    const { lookups } = mockMarkAsProcessed({ id: 5, is_processed: false }, { refs: { vehicles: VEHICLE } });

    await containerModel.markAsProcessed(5, { vehicle_id: 7 });

    expect(lookups.vehicles.whereNull).toHaveBeenCalledWith('deleted_at');
    // Ligne verrouillée : deux traitements simultanés ne l'envoient pas deux fois en mission.
    expect(lookups.vehicles.forUpdate).toHaveBeenCalled();
  });

  it('refuses (404) an unknown driver, without writing', async () => {
    const { update, insert } = mockMarkAsProcessed(
      { id: 5, is_processed: false },
      { refs: { vehicles: VEHICLE, drivers: undefined } }
    );

    await expect(containerModel.markAsProcessed(5, { vehicle_id: 7, driver_id: 88 })).rejects.toMatchObject({
      status: 404,
      message: "Le chauffeur #88 n'existe pas.",
    });
    expect(update).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('records the movement once the vehicle and the driver exist', async () => {
    const { insert } = mockMarkAsProcessed({ id: 5, is_processed: false }, { refs: { vehicles: VEHICLE, drivers: { id: 8 } } });

    await containerModel.markAsProcessed(5, { vehicle_id: 7, driver_id: 8 });

    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ vehicle_id: 7, driver_id: 8 }));
  });

  it('opens the mission of the vehicle and sends it on mission (live processing)', async () => {
    const { missionInsert, vehicleStatus } = mockMarkAsProcessed(
      { id: 5, type: '40HC', is_processed: false },
      { refs: { vehicles: { ...VEHICLE, driver_id: 12 } } }
    );

    await containerModel.markAsProcessed(5, { vehicle_id: 7, user_id: 3 });

    // Sans chauffeur désigné, celui du véhicule conduit la mission.
    expect(missionInsert).toHaveBeenCalledWith({
      vehicle_id: 7,
      container_id: 5,
      movement_id: 90,
      driver_id: 12,
      started_at: 'NOW()',
      ended_at: null,
      created_by: 3,
    });
    expect(vehicleStatus).toHaveBeenCalledWith({ status: 'en_mission' });
  });

  it('records a historical mission (import) already over, without changing the vehicle status', async () => {
    const { missionInsert, vehicleStatus } = mockMarkAsProcessed({ id: 5, type: '20FT', is_processed: false }, { refs: { vehicles: VEHICLE } });

    await containerModel.markAsProcessed(5, { vehicle_id: 7, processed_at: '2026-04-01T08:30:00+01:00' });

    expect(missionInsert).toHaveBeenCalledWith(expect.objectContaining({ ended_at: 'NOW()', started_at: 'NOW()' }));
    expect(vehicleStatus).not.toHaveBeenCalled();
  });

  it('does not open any mission without a vehicle', async () => {
    const { missionInsert } = mockMarkAsProcessed({ id: 5, is_processed: false });

    await containerModel.markAsProcessed(5, {});

    expect(missionInsert).not.toHaveBeenCalled();
  });

  it.each([
    [
      'a lone trailer (former type)',
      { ...VEHICLE, type: 'REMORQUE', plate_number: 'CMSRLT0001' },
      '40HC',
      'CMSRLT0001 est une remorque seule (ancien type) : choisissez le tracteur qui la tire, ou un camion porteur.',
    ],
    [
      'a rigid truck with a 40-foot container',
      { ...VEHICLE, type: 'PORTEUR', plate_number: 'CMPO0001' },
      '40FT',
      'Le camion porteur CMPO0001 transporte des conteneurs de 20 pieds au plus : ce conteneur est un 40FT. Choisissez un tracteur + semi-remorque.',
    ],
    [
      'a vehicle in maintenance',
      { ...VEHICLE, status: 'maintenance' },
      '20FT',
      'Le véhicule TRSRLT0018 est en maintenance : il ne peut pas partir en mission.',
    ],
    [
      'a vehicle already on a mission (one at a time)',
      { ...VEHICLE, status: 'en_mission' },
      '20FT',
      'Le véhicule TRSRLT0018 est déjà en mission : terminez-la avant de lui confier un autre conteneur.',
    ],
  ])('refuses (409) %s, without writing anything', async (_label, vehicle, type, message) => {
    const { update, insert, missionInsert } = mockMarkAsProcessed({ id: 5, type, is_processed: false }, { refs: { vehicles: vehicle } });

    await expect(containerModel.markAsProcessed(5, { vehicle_id: 7 })).rejects.toMatchObject({ status: 409, message });
    expect(update).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
    expect(missionInsert).not.toHaveBeenCalled();
  });

  it('lets a rigid truck carry a 20-foot container', async () => {
    const { missionInsert } = mockMarkAsProcessed({ id: 5, type: '20FT', is_processed: false }, { refs: { vehicles: { ...VEHICLE, type: 'PORTEUR' } } });

    await containerModel.markAsProcessed(5, { vehicle_id: 7 });

    expect(missionInsert).toHaveBeenCalled();
  });

  it('turns two simultaneous missions of the same vehicle into a readable 409', async () => {
    const { missionInsert } = mockMarkAsProcessed({ id: 5, type: '20FT', is_processed: false }, { refs: { vehicles: VEHICLE } });
    missionInsert.mockRejectedValue(Object.assign(new Error('duplicate'), { code: '23505', constraint: 'vehicle_missions_one_open_per_vehicle' }));

    await expect(containerModel.markAsProcessed(5, { vehicle_id: 7 })).rejects.toMatchObject({
      status: 409,
      message: 'Le véhicule TRSRLT0018 vient de partir en mission : actualisez la page, puis choisissez-en un autre.',
    });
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
      { sql: 'EXISTS (SELECT 1 FROM container_movements m WHERE m.container_id = c.id) AS has_movements', bindings: undefined }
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
    });
    expect(movements.where).toHaveBeenCalledWith('m.container_id', 5);
    expect(movements.orderBy).toHaveBeenCalledWith([
      { column: 'm.movement_datetime', order: 'desc' },
      { column: 'm.id', order: 'desc' },
    ]);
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

    expect(insert.insert).toHaveBeenCalledWith({ ...NEW_CONTAINER, consignee_client_id: 9 });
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

  it('refuses (409) a container linked to a sale, before the database does', async () => {
    const del = chain();
    mockTables({
      containers: [chain({ first: { id: 1 } }), del],
      container_movements: [chain({ first: { count: '0' } })],
      sales: [chain({ first: { count: '2' } })],
    });

    await expect(containerModel.remove(1)).rejects.toMatchObject({
      status: 409,
      message: 'Impossible de supprimer un conteneur lié à une vente.',
    });
    expect(del.del).not.toHaveBeenCalled();
  });

  it('deletes a container without movements', async () => {
    const del = chain();
    mockTables({
      containers: [chain({ first: { id: 1 } }), del],
      container_movements: [chain({ first: { count: '0' } })],
      sales: [chain({ first: { count: '0' } })],
    });

    await expect(containerModel.remove(1)).resolves.toEqual({ id: 1 });
    expect(del.del).toHaveBeenCalled();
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
  // Transaction simulée : conteneur (lecture), mise à jour conditionnelle, mouvement IN actif.
  function mockCancel({ container, updatedRows, movementRows = [{ id: 31 }], missionRows = [] }) {
    const rows = updatedRows ?? (container ? [{ ...container, is_processed: false, departure_datetime: null }] : []);
    const containerUpdate = jest.fn().mockReturnValue({ returning: jest.fn().mockResolvedValue(rows) });
    const conditionalWhere = jest.fn().mockReturnValue({ update: containerUpdate });
    const movementQuery = {
      where: jest.fn().mockReturnThis(),
      whereNull: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      returning: jest.fn().mockResolvedValue(movementRows),
    };
    const bookingQuery = { where: jest.fn().mockReturnThis(), first: jest.fn().mockResolvedValue(container?.booking ?? { id: 10, deleted_at: null }) };
    const missionQuery = {
      where: jest.fn().mockReturnThis(),
      whereNull: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      returning: jest.fn().mockResolvedValue(missionRows),
    };
    const vehicleQuery = { where: jest.fn().mockReturnThis(), update: jest.fn().mockReturnThis(), returning: jest.fn().mockResolvedValue([{ id: 7 }]) };
    const trx = jest.fn((table) => {
      if (table === 'container_movements') return movementQuery;
      if (table === 'bookings') return bookingQuery;
      if (table === 'vehicle_missions') return missionQuery;
      if (table === 'vehicles') return vehicleQuery;
      return {
        where: jest.fn((criteria) =>
          'is_processed' in criteria ? conditionalWhere(criteria) : { first: jest.fn().mockResolvedValue(container) }
        ),
      };
    });
    trx.fn = { now: jest.fn(() => 'NOW()') };
    db.transaction.mockImplementation((callback) => callback(trx));
    return { trx, containerUpdate, conditionalWhere, movementQuery, missionQuery, vehicleQuery };
  }

  const PROCESSED = { id: 5, booking_id: 10, is_processed: true };

  it('sets the container back to unprocessed and marks its active IN movement as cancelled (never deleted)', async () => {
    const { containerUpdate, conditionalWhere, movementQuery } = mockCancel({ container: PROCESSED });

    const result = await containerModel.cancelProcessing(5, { reason: 'Mauvais conteneur scanné', userId: 2 });

    expect(conditionalWhere).toHaveBeenCalledWith({ id: 5, is_processed: true });
    expect(containerUpdate).toHaveBeenCalledWith({ is_processed: false, departure_datetime: null });
    expect(movementQuery.where).toHaveBeenCalledWith({ container_id: 5, movement_type: 'IN' });
    expect(movementQuery.whereNull).toHaveBeenCalledWith('cancelled_at');
    expect(movementQuery.update).toHaveBeenCalledWith({ cancelled_at: 'NOW()', cancelled_by: 2, cancel_reason: 'Mauvais conteneur scanné' });
    expect(result).toMatchObject({ id: 5, is_processed: false, cancelled_movement_id: 31, freed_vehicle_id: null });
  });

  it('cancels the mission born from this processing and frees its vehicle when it was in progress', async () => {
    const { missionQuery, vehicleQuery } = mockCancel({ container: PROCESSED, missionRows: [{ vehicle_id: 7, ended_at: null }] });

    const result = await containerModel.cancelProcessing(5, { reason: 'Erreur', userId: 2 });

    expect(missionQuery.where).toHaveBeenCalledWith({ movement_id: 31 });
    expect(missionQuery.update).toHaveBeenCalledWith({ cancelled_at: 'NOW()' });
    expect(vehicleQuery.where).toHaveBeenCalledWith({ id: 7, status: 'en_mission' });
    expect(vehicleQuery.update).toHaveBeenCalledWith({ status: 'disponible' });
    expect(result.freed_vehicle_id).toBe(7);
  });

  it('cancels an already ended mission without touching the vehicle status', async () => {
    const { vehicleQuery } = mockCancel({ container: PROCESSED, missionRows: [{ vehicle_id: 7, ended_at: '2026-10-01T10:00:00Z' }] });

    await containerModel.cancelProcessing(5, { reason: 'Erreur', userId: 2 });

    expect(vehicleQuery.update).not.toHaveBeenCalled();
  });

  it('returns null for an unknown container', async () => {
    mockCancel({ container: undefined });

    await expect(containerModel.cancelProcessing(99, { reason: 'x', userId: 2 })).resolves.toBeNull();
  });

  it('refuses (409) a container that is not processed', async () => {
    mockCancel({ container: { ...PROCESSED, is_processed: false } });

    await expect(containerModel.cancelProcessing(5, { reason: 'x', userId: 2 })).rejects.toMatchObject({
      status: 409,
      message: "Ce conteneur n'est pas marqué comme traité.",
    });
  });

  it('refuses (409) when another request cancelled it first', async () => {
    const { movementQuery } = mockCancel({ container: PROCESSED, updatedRows: [] });

    await expect(containerModel.cancelProcessing(5, { reason: 'x', userId: 2 })).rejects.toMatchObject({ status: 409 });
    expect(movementQuery.update).not.toHaveBeenCalled();
  });

  it('refuses (409) on a deleted booking: it would hold an unprocessed container again', async () => {
    const { containerUpdate } = mockCancel({ container: { ...PROCESSED, booking: { id: 10, deleted_at: '2026-10-01' } } });

    await expect(containerModel.cancelProcessing(5, { reason: 'x', userId: 2 })).rejects.toMatchObject({
      status: 409,
      message: 'Impossible : le booking de ce conteneur a été supprimé.',
    });
    expect(containerUpdate).not.toHaveBeenCalled();
  });

  it('runs inside the caller transaction when one is given (audit)', async () => {
    const { trx } = mockCancel({ container: PROCESSED });

    await containerModel.cancelProcessing(5, { reason: 'x', userId: 2 }, trx);

    expect(db.transaction).not.toHaveBeenCalled();
  });
});
