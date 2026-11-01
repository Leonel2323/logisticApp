jest.mock('../../config/db', () => jest.fn());

const db = require('../../config/db');
const bookingModel = require('../bookingModel');

function mockQuery(result) {
  const query = {
    where: jest.fn().mockReturnThis(),
    whereNot: jest.fn().mockReturnThis(),
    first: jest.fn().mockResolvedValue(result),
  };
  db.mockReturnValue(query);
  return query;
}

afterEach(() => {
  jest.clearAllMocks();
});

describe('findByBookingNumber', () => {
  it('returns the booking matching the booking number', async () => {
    const booking = { id: 103, booking_number: 'ZU1400003', shipping_company: 'YANG MING' };
    const query = mockQuery(booking);

    const result = await bookingModel.findByBookingNumber('ZU1400003');

    expect(db).toHaveBeenCalledWith('bookings');
    expect(query.where).toHaveBeenCalledWith({ booking_number: 'ZU1400003' });
    expect(query.whereNot).not.toHaveBeenCalled();
    expect(query.first).toHaveBeenCalled();
    expect(result).toEqual(booking);
  });

  it('excludes the given id when provided', async () => {
    const query = mockQuery(undefined);

    await bookingModel.findByBookingNumber('ZU1400003', 103);

    expect(query.whereNot).toHaveBeenCalledWith({ id: 103 });
  });

  it('returns undefined when no booking has this number', async () => {
    mockQuery(undefined);

    const result = await bookingModel.findByBookingNumber('INCONNU');

    expect(result).toBeUndefined();
  });
});

describe('findByBookingNumbers', () => {
  it('fetches all the given booking numbers in one query, deleted ones included', async () => {
    const rows = [{ id: 7, booking_number: 'BK9900001', deleted_at: null }];
    const query = { whereIn: jest.fn().mockReturnThis(), whereNull: jest.fn(), select: jest.fn().mockResolvedValue(rows) };
    db.mockReturnValue(query);

    const result = await bookingModel.findByBookingNumbers(['BK9900001']);

    expect(query.whereIn).toHaveBeenCalledWith('booking_number', ['BK9900001']);
    expect(query.whereNull).not.toHaveBeenCalled();
    expect(result).toEqual(rows);
  });

  it('does not query the database for an empty list', async () => {
    await expect(bookingModel.findByBookingNumbers([])).resolves.toEqual([]);
    expect(db).not.toHaveBeenCalled();
  });
});

// db('bookings') et db('clients') renvoient chacun leur propre requête simulée.
function mockTables({ existingBooking, client, inserted, updated, otherClientFiles = 0 } = {}) {
  const bookings = {
    where: jest.fn().mockReturnThis(),
    whereNot: jest.fn().mockReturnThis(),
    whereNull: jest.fn().mockReturnThis(),
    leftJoin: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    first: jest.fn().mockResolvedValue(existingBooking),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    returning: jest.fn().mockResolvedValue([inserted ?? updated]),
  };
  const clients = { where: jest.fn().mockReturnThis(), first: jest.fn().mockResolvedValue(client) };
  const billingFiles = {
    where: jest.fn().mockReturnThis(),
    whereNot: jest.fn().mockReturnThis(),
    count: jest.fn().mockReturnThis(),
    first: jest.fn().mockResolvedValue({ count: String(otherClientFiles) }),
  };
  const tables = { clients, billing_files: billingFiles };
  db.mockImplementation((table) => tables[table] ?? bookings);
  db.raw = jest.fn((sql) => sql); // statut calculé (STATUS_SQL) dans le select
  return { bookings, clients, billingFiles };
}

const NEW_BOOKING = { booking_number: 'BK0001', shipping_company: 'MAERSK', client_id: 999, start_date: '2026-10-10' };

describe('create — numéro saisi, jamais attribué par l’application', () => {
  it('keeps the given number and never touches a sequence', async () => {
    const { bookings } = mockTables({ client: { id: 999 }, inserted: { id: 1 } });
    db.raw = jest.fn();

    await bookingModel.create({ ...NEW_BOOKING, booking_number: 'ZU1400003' });

    expect(db.raw).not.toHaveBeenCalled();
    expect(bookings.insert).toHaveBeenCalledWith(expect.objectContaining({ booking_number: 'ZU1400003' }));
  });

  it('refuses (400) a booking without number instead of generating one', async () => {
    const { bookings } = mockTables({ client: { id: 999 }, inserted: { id: 1 } });
    const { booking_number: _omitted, ...withoutNumber } = NEW_BOOKING;

    await expect(bookingModel.create(withoutNumber)).rejects.toMatchObject({ status: 400, message: 'Le numéro de booking est requis.' });
    expect(bookings.insert).not.toHaveBeenCalled();
  });

  it('stores the author given by the controller', async () => {
    const { bookings } = mockTables({ client: { id: 999 }, inserted: { id: 1 } });

    await bookingModel.create({ ...NEW_BOOKING, planned_quantity: 4, created_by: 3 });

    expect(bookings.insert).toHaveBeenCalledWith(expect.objectContaining({ planned_quantity: 4, created_by: 3 }));
  });
});

describe('findSnapshot — valeurs avant modification (journal)', () => {
  it('reads only the known fields that change, with the author', async () => {
    const query = chain({ first: { id: 7, created_by: 3, planned_quantity: 10 } });
    db.mockReturnValueOnce(query);
    db.raw = jest.fn((sql) => sql);

    await expect(bookingModel.findSnapshot(7, ['planned_quantity', 'unknown'])).resolves.toEqual({ id: 7, created_by: 3, planned_quantity: 10 });
    expect(query.whereNull).toHaveBeenCalledWith('deleted_at');
    expect(query.select).toHaveBeenCalledWith('id', 'created_by', 'planned_quantity');
  });

  it('formats the dates as days (no time zone shift)', async () => {
    const query = chain({ first: { id: 7 } });
    db.mockReturnValueOnce(query);
    db.raw = jest.fn((sql) => sql);

    await bookingModel.findSnapshot(7, ['end_date']);

    expect(query.select).toHaveBeenCalledWith('id', 'created_by', "to_char(end_date, 'YYYY-MM-DD') AS end_date");
  });

  it('returns null for an unknown booking', async () => {
    db.mockReturnValueOnce(chain({ first: undefined }));
    await expect(bookingModel.findSnapshot(99, ['end_date'])).resolves.toBeNull();
  });
});

describe('create — vérification du client (FK)', () => {
  it('rejects an unknown client with a French 404, without inserting', async () => {
    const { bookings, clients } = mockTables({ client: undefined });

    await expect(bookingModel.create(NEW_BOOKING)).rejects.toMatchObject({ status: 404, message: "Le client #999 n'existe pas." });
    expect(clients.where).toHaveBeenCalledWith({ id: 999 });
    expect(bookings.insert).not.toHaveBeenCalled();
  });

  it('inserts when the client exists', async () => {
    const { bookings } = mockTables({ client: { id: 999 }, inserted: { id: 1, ...NEW_BOOKING } });

    await expect(bookingModel.create(NEW_BOOKING)).resolves.toMatchObject({ id: 1 });
    expect(bookings.insert).toHaveBeenCalledWith(NEW_BOOKING);
  });
});

describe('update — vérification du client (FK)', () => {
  it('rejects an unknown client with a French 404, without updating', async () => {
    const { bookings } = mockTables({ client: undefined });

    await expect(bookingModel.update(7, { client_id: 999 })).rejects.toMatchObject({ status: 404, message: "Le client #999 n'existe pas." });
    expect(bookings.update).not.toHaveBeenCalled();
  });

  it('refuses (409) a new client while billing files that are not cancelled stay in the name of another client', async () => {
    const { bookings, billingFiles } = mockTables({ client: { id: 999 }, otherClientFiles: 2 });

    await expect(bookingModel.update(7, { client_id: 999 })).rejects.toMatchObject({
      status: 409,
      message: 'Impossible de changer le client de cette réservation : 2 dossier(s) de facturation non annulé(s) sont au nom d’un autre client.',
    });
    expect(billingFiles.where).toHaveBeenCalledWith({ booking_id: 7 });
    expect(billingFiles.whereNot).toHaveBeenCalledWith({ status: 'annule' });
    expect(billingFiles.whereNot).toHaveBeenCalledWith({ client_id: 999 });
    expect(bookings.update).not.toHaveBeenCalled();
  });

  it('changes the client when every file that is not cancelled is already in its name (or there is none)', async () => {
    const { bookings } = mockTables({ client: { id: 999 }, otherClientFiles: 0, updated: { id: 7 }, existingBooking: { id: 7 } });

    await expect(bookingModel.update(7, { client_id: 999 })).resolves.toMatchObject({ id: 7 });
    expect(bookings.update).toHaveBeenCalledWith({ client_id: 999 });
  });

  it('does not look up the client when it is not changed', async () => {
    // update relit le booking (findOne) pour renvoyer son statut recalculé.
    const { clients } = mockTables({ updated: { id: 7 }, existingBooking: { id: 7, status: 'retard' } });

    await expect(bookingModel.update(7, { end_date: '2026-01-01' })).resolves.toMatchObject({ id: 7, status: 'retard' });
    expect(clients.where).not.toHaveBeenCalled();
  });
});

describe('update — cohérence des dates avec le booking enregistré', () => {
  it('rejects an end date before the stored start date, without updating', async () => {
    const { bookings } = mockTables({ existingBooking: { id: 7, start_date: '2026-05-01', end_date: null } });

    await expect(bookingModel.update(7, { end_date: new Date('2026-04-01') })).rejects.toMatchObject({
      status: 400,
      message: 'La date de fin doit être postérieure ou égale à la date de début.',
    });
    expect(bookings.update).not.toHaveBeenCalled();
  });

  it('rejects a start date after the stored end date', async () => {
    mockTables({ existingBooking: { id: 7, start_date: '2026-05-01', end_date: '2026-05-31' } });

    await expect(bookingModel.update(7, { start_date: '2026-06-15' })).rejects.toMatchObject({ status: 400 });
  });

  it('accepts removing the end date', async () => {
    const { bookings } = mockTables({ updated: { id: 7 }, existingBooking: { id: 7, start_date: '2026-05-01', end_date: '2026-05-31' } });

    await bookingModel.update(7, { end_date: null });

    expect(bookings.update).toHaveBeenCalledWith({ end_date: null });
  });

  it('returns null for an unknown booking when changing its dates', async () => {
    const { bookings } = mockTables({ existingBooking: undefined });

    await expect(bookingModel.update(999, { end_date: '2026-05-31' })).resolves.toBeNull();
    expect(bookings.update).not.toHaveBeenCalled();
  });
});

describe('remove — conteneurs non traités', () => {
  function mockRemove({ booking, pending, files = 0 }) {
    const bookings = {
      where: jest.fn().mockReturnThis(),
      whereNull: jest.fn().mockReturnThis(),
      first: jest.fn().mockResolvedValue(booking),
      update: jest.fn().mockResolvedValue(1),
    };
    const containers = {
      where: jest.fn().mockReturnThis(),
      count: jest.fn().mockReturnThis(),
      first: jest.fn().mockResolvedValue({ count: String(pending) }),
    };
    const billingFiles = {
      where: jest.fn().mockReturnThis(),
      whereNot: jest.fn().mockReturnThis(),
      count: jest.fn().mockReturnThis(),
      first: jest.fn().mockResolvedValue({ count: String(files) }),
    };
    const tables = { containers, billing_files: billingFiles };
    db.mockImplementation((table) => tables[table] ?? bookings);
    db.fn = { now: jest.fn(() => 'NOW()') };
    return { bookings, containers, billingFiles };
  }

  it('refuses (409) while containers are still waiting to be processed', async () => {
    const { bookings, containers } = mockRemove({ booking: { id: 7 }, pending: 2 });

    await expect(bookingModel.remove(7)).rejects.toMatchObject({
      status: 409,
      message: 'Impossible de supprimer cette réservation : 2 conteneur(s) non traité(s).',
    });
    expect(containers.where).toHaveBeenCalledWith({ booking_id: 7, is_processed: false });
    expect(bookings.update).not.toHaveBeenCalled();
  });

  it('refuses (409) while a billing file that is not cancelled relies on the booking', async () => {
    const { bookings, billingFiles } = mockRemove({ booking: { id: 7 }, pending: 0, files: 1 });

    await expect(bookingModel.remove(7)).rejects.toMatchObject({
      status: 409,
      message: 'Impossible de supprimer cette réservation : 1 dossier(s) de facturation non annulé(s).',
    });
    expect(billingFiles.where).toHaveBeenCalledWith({ booking_id: 7 });
    expect(billingFiles.whereNot).toHaveBeenCalledWith({ status: 'annule' });
    expect(bookings.update).not.toHaveBeenCalled();
  });

  it('soft-deletes a booking whose containers are all processed (or that has none)', async () => {
    const { bookings } = mockRemove({ booking: { id: 7 }, pending: 0 });

    await expect(bookingModel.remove(7)).resolves.toEqual({ id: 7 });
    expect(bookings.update).toHaveBeenCalledWith({ deleted_at: 'NOW()' });
  });

  it('returns null for an unknown or already deleted booking', async () => {
    mockRemove({ booking: undefined, pending: 0 });

    await expect(bookingModel.remove(99)).resolves.toBeNull();
  });
});

// Requête Knex simulée : chaque méthode est chaînable et la requête est
// « thenable » (await renvoie `rows`) ; first() renvoie `first`.
function chain({ rows = [], first } = {}) {
  const query = {};
  ['where', 'whereNot', 'whereNull', 'whereRaw', 'whereILike', 'orWhereILike', 'leftJoin', 'select', 'count', 'orderBy', 'limit', 'offset', 'distinct'].forEach((method) => {
    query[method] = jest.fn(() => query);
  });
  query.where = jest.fn((arg, ...rest) => {
    if (typeof arg === 'function') arg(query);
    return query;
  });
  query.first = jest.fn().mockResolvedValue(first);
  query.then = (resolve, reject) => Promise.resolve(rows).then(resolve, reject);
  return query;
}

describe('findAll — pagination et filtres', () => {
  beforeEach(() => {
    db.raw = jest.fn((sql) => sql);
  });

  it('pages with the defaults (10 per page) and computes totalPages', async () => {
    const countQuery = chain({ first: { count: '45' } });
    const dataQuery = chain({ rows: [{ id: 1 }] });
    db.mockReturnValueOnce(countQuery).mockReturnValueOnce(dataQuery);

    const result = await bookingModel.findAll({});

    expect(db).toHaveBeenCalledWith('bookings as b');
    expect(dataQuery.whereNull).toHaveBeenCalledWith('b.deleted_at');
    expect(dataQuery.limit).toHaveBeenCalledWith(10);
    expect(dataQuery.offset).toHaveBeenCalledWith(0);
    expect(result).toEqual({ data: [{ id: 1 }], pagination: { page: 1, limit: 10, total: 45, totalPages: 5 } });
  });

  it('applies every filter, the computed status included, to both queries', async () => {
    const countQuery = chain({ first: { count: '0' } });
    const dataQuery = chain();
    db.mockReturnValueOnce(countQuery).mockReturnValueOnce(dataQuery);

    const result = await bookingModel.findAll({ status: 'retard', shipping_company: 'MSC', client_id: 5, search: 'BK', page: 3, limit: 10 });

    for (const query of [countQuery, dataQuery]) {
      expect(query.whereRaw).toHaveBeenCalledWith(expect.stringContaining('= ?'), ['retard']);
      expect(query.where).toHaveBeenCalledWith('b.shipping_company', 'MSC');
      expect(query.where).toHaveBeenCalledWith('b.client_id', 5);
      expect(query.whereILike).toHaveBeenCalledWith('b.booking_number', '%BK%');
      expect(query.orWhereILike).toHaveBeenCalledWith('b.shipping_company', '%BK%');
      expect(query.orWhereILike).toHaveBeenCalledWith('c.name', '%BK%');
      expect(query.leftJoin).toHaveBeenCalledWith('clients as c', 'c.id', 'b.client_id');
    }
    expect(dataQuery.offset).toHaveBeenCalledWith(20);
    expect(result.pagination).toEqual({ page: 3, limit: 10, total: 0, totalPages: 0 });
  });

  it('falls back to page 1 for an invalid page number', async () => {
    db.mockReturnValueOnce(chain({ first: { count: '1' } })).mockReturnValueOnce(chain());

    const result = await bookingModel.findAll({ page: -2, limit: 0 });

    expect(result.pagination).toMatchObject({ page: 1, limit: 10 });
  });

  it('returns the client name and code with each booking', async () => {
    const dataQuery = chain();
    db.mockReturnValueOnce(chain({ first: { count: '0' } })).mockReturnValueOnce(dataQuery);

    await bookingModel.findAll({});

    expect(dataQuery.select).toHaveBeenCalledWith(
      'b.*',
      expect.stringContaining('AS status'),
      expect.stringContaining('AS attached_count'),
      expect.stringContaining('AS days_past_end'),
      'c.name as client_name',
      'c.code as client_code'
    );
  });

  it('breaks created_at ties by id, so that paging never repeats or skips a booking', async () => {
    const dataQuery = chain();
    db.mockReturnValueOnce(chain({ first: { count: '0' } })).mockReturnValueOnce(dataQuery);

    await bookingModel.findAll({});

    expect(dataQuery.orderBy.mock.calls).toEqual([
      ['b.created_at', 'desc'],
      ['b.id', 'desc'],
    ]);
  });

  it('escapes the LIKE wildcards of the search', async () => {
    const dataQuery = chain();
    db.mockReturnValueOnce(chain({ first: { count: '0' } })).mockReturnValueOnce(dataQuery);

    // Saisie : 50%_a\b
    await bookingModel.findAll({ search: '50%_a\\b' });

    expect(dataQuery.whereILike).toHaveBeenCalledWith('b.booking_number', '%50\\%\\_a\\\\b%');
  });
});

describe('findById', () => {
  beforeEach(() => {
    db.raw = jest.fn((sql) => sql);
  });

  it('returns the booking with its containers', async () => {
    const containers = [{ id: 501, booking_id: 7 }];
    db.mockReturnValueOnce(chain({ first: { id: 7, status: 'en_cours' } })).mockReturnValueOnce(chain({ rows: containers }));

    await expect(bookingModel.findById(7)).resolves.toEqual({ id: 7, status: 'en_cours', containers });
    expect(db).toHaveBeenLastCalledWith('containers');
  });

  it('returns the client name and code with the booking', async () => {
    const bookingQuery = chain({ first: { id: 7 } });
    db.mockReturnValueOnce(bookingQuery).mockReturnValueOnce(chain({ rows: [] }));

    await bookingModel.findById(7);

    expect(bookingQuery.leftJoin).toHaveBeenCalledWith('clients as c', 'c.id', 'b.client_id');
    expect(bookingQuery.select).toHaveBeenCalledWith(
      'b.*',
      expect.stringContaining('AS status'),
      expect.stringContaining('AS attached_count'),
      expect.stringContaining('AS days_past_end'),
      'c.name as client_name',
      'c.code as client_code'
    );
  });

  it('returns null (without loading containers) for an unknown or deleted booking', async () => {
    db.mockReturnValueOnce(chain({ first: undefined }));

    await expect(bookingModel.findById(99)).resolves.toBeNull();
    expect(db).toHaveBeenCalledTimes(1);
  });
});

describe('create / update — numéro déjà utilisé', () => {
  it('create refuses a booking number already used (409), even by a deleted booking', async () => {
    const { bookings } = mockTables({ existingBooking: { id: 3, deleted_at: '2026-01-01' } });

    await expect(bookingModel.create(NEW_BOOKING)).rejects.toMatchObject({
      status: 409,
      message: 'Le numéro de booking "BK0001" est déjà utilisé.',
    });
    expect(bookings.insert).not.toHaveBeenCalled();
  });

  it('create returns the new booking « en attente » (no container yet)', async () => {
    mockTables({ client: { id: 999 }, inserted: { id: 1, ...NEW_BOOKING } });

    await expect(bookingModel.create(NEW_BOOKING)).resolves.toMatchObject({ status: 'en_attente' });
  });

  it('update refuses a number used by another booking (409), excluding itself', async () => {
    const { bookings } = mockTables({ existingBooking: { id: 3 } });

    await expect(bookingModel.update(7, { booking_number: 'BK0001' })).rejects.toMatchObject({ status: 409 });
    expect(bookings.whereNot).toHaveBeenCalledWith({ id: 7 });
    expect(bookings.update).not.toHaveBeenCalled();
  });

  it('update returns null for an unknown or deleted booking', async () => {
    const { bookings } = mockTables({ updated: undefined });

    await expect(bookingModel.update(99, { shipping_company: 'MSC' })).resolves.toBeNull();
    expect(bookings.whereNull).toHaveBeenCalledWith('deleted_at');
  });
});

describe('listShippingCompanies', () => {
  it('returns the distinct companies of active bookings, as plain strings', async () => {
    const query = chain({ rows: [{ shipping_company: 'MAERSK' }, { shipping_company: 'MSC' }] });
    db.mockReturnValue(query);

    await expect(bookingModel.listShippingCompanies()).resolves.toEqual(['MAERSK', 'MSC']);
    expect(query.whereNull).toHaveBeenCalledWith('deleted_at');
    expect(query.distinct).toHaveBeenCalledWith('shipping_company');
  });
});

describe('getStats', () => {
  it('runs one parameterised aggregate (one row per type), never interpolating the id', async () => {
    const rows = [{ type: '40FT', qte_bk: 2, qte_enl: 1 }];
    db.raw = jest.fn().mockResolvedValue({ rows });

    await expect(bookingModel.getStats('7; DROP TABLE bookings')).resolves.toEqual(rows);

    const [sql, bindings] = db.raw.mock.calls[0];
    // Les types (dans l'ordre d'affichage) puis l'id : tout est passé en paramètre.
    expect(bindings).toEqual(['40HC', 1, '40FT', 2, '20FT', 3, '10FT', 4, '7; DROP TABLE bookings']);
    expect(sql).not.toContain('DROP TABLE');
    expect(sql).toContain('b.deleted_at IS NULL');
    expect(sql).toContain('VALUES (?::varchar, ?::int), (?::varchar, ?::int), (?::varchar, ?::int), (?::varchar, ?::int)');
  });
});
