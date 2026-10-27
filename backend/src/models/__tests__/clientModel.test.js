jest.mock('../../config/db', () => jest.fn());

const db = require('../../config/db');
const clientModel = require('../clientModel');

function mockQuery(result) {
  const query = {
    where: jest.fn().mockReturnThis(),
    first: jest.fn().mockResolvedValue(result),
  };
  db.mockReturnValue(query);
  return query;
}

// Requête chaînable : chaque appel à first() consomme le résultat suivant de la file.
function chain({ firsts = [], returning } = {}) {
  const query = {
    where: jest.fn().mockReturnThis(),
    orWhere: jest.fn().mockReturnThis(),
    whereNot: jest.fn().mockReturnThis(),
    whereRaw: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    count: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    del: jest.fn().mockResolvedValue(1),
    returning: jest.fn().mockResolvedValue(returning),
    first: jest.fn(),
  };
  firsts.forEach((value) => query.first.mockResolvedValueOnce(value));
  return query;
}

// db('clients') et db('bookings') renvoient chacun leur propre requête simulée.
function mockTables(tables) {
  db.mockImplementation((table) => tables[table]);
}

beforeEach(() => {
  db.raw = jest.fn((sql) => sql);
});

afterEach(() => {
  jest.resetAllMocks();
});

describe('findByName', () => {
  it('returns the client matching the exact name', async () => {
    const client = { id: 62, code: 'CLI0062', name: 'WOURI LOGISTICS 11' };
    const query = mockQuery(client);

    const result = await clientModel.findByName('WOURI LOGISTICS 11');

    expect(db).toHaveBeenCalledWith('clients');
    expect(query.where).toHaveBeenCalledWith({ name: 'WOURI LOGISTICS 11' });
    expect(query.first).toHaveBeenCalled();
    expect(result).toEqual(client);
  });

  it('returns undefined when no client has this name', async () => {
    mockQuery(undefined);

    const result = await clientModel.findByName('INCONNU');

    expect(result).toBeUndefined();
  });
});

describe('generateClientCode', () => {
  it('returns the next code after the highest CLI code', async () => {
    const clients = chain({ firsts: [{ max: 51 }] });
    mockTables({ clients });

    const code = await clientModel.generateClientCode();

    // 1 à 9 chiffres : un code saisi démesuré ne bloque pas la génération.
    expect(clients.whereRaw).toHaveBeenCalledWith('code ~ ?', ['^CLI[0-9]{1,9}$']);
    expect(code).toBe('CLI0052');
  });

  it('starts at CLI0001 when no client has a CLI code', async () => {
    mockTables({ clients: chain({ firsts: [{ max: null }] }) });

    await expect(clientModel.generateClientCode()).resolves.toBe('CLI0001');
  });

  it('accepts the max returned as a string (BIGINT from pg)', async () => {
    mockTables({ clients: chain({ firsts: [{ max: '9' }] }) });

    await expect(clientModel.generateClientCode()).resolves.toBe('CLI0010');
  });

  it('goes beyond 4 digits after CLI9999', async () => {
    mockTables({ clients: chain({ firsts: [{ max: '9999' }] }) });

    await expect(clientModel.generateClientCode()).resolves.toBe('CLI10000');
  });

  it('uses the transaction it is given', async () => {
    const trx = jest.fn(() => chain({ firsts: [{ max: 1 }] }));

    await expect(clientModel.generateClientCode(trx)).resolves.toBe('CLI0002');
    expect(trx).toHaveBeenCalledWith('clients');
    expect(db).not.toHaveBeenCalled();
  });
});

describe('create', () => {
  it('generates the code, defaults the type and stores the phone in E.164', async () => {
    const inserted = { id: 53, code: 'CLI0052', name: 'SOCAMAR', type: 'imp_exp' };
    // 1) nom libre, 2) MAX des codes
    const clients = chain({ firsts: [undefined, { max: 51 }], returning: [inserted] });
    mockTables({ clients });

    const result = await clientModel.create({ name: '  SOCAMAR ', phone: ' 699 00-11.22 ' });

    expect(clients.insert).toHaveBeenCalledWith({
      name: 'SOCAMAR',
      code: 'CLI0052',
      type: 'imp_exp',
      phone: '+237699001122',
    });
    expect(result).toEqual(inserted);
  });

  it('compares the name case-insensitively', async () => {
    const clients = chain({ firsts: [undefined, { max: 0 }], returning: [{ id: 1 }] });
    mockTables({ clients });

    await clientModel.create({ name: 'Socamar' });

    expect(clients.whereRaw).toHaveBeenCalledWith('lower(name) = lower(?)', ['Socamar']);
  });

  it('keeps a provided code once its uniqueness is checked', async () => {
    // 1) nom libre, 2) code libre
    const clients = chain({ firsts: [undefined, undefined], returning: [{ id: 1 }] });
    mockTables({ clients });

    await clientModel.create({ code: ' CLI0100 ', name: 'SOCAMAR', type: 'intermediaire' });

    expect(clients.where).toHaveBeenCalledWith({ code: 'CLI0100' });
    expect(clients.select).not.toHaveBeenCalled();
    expect(clients.insert).toHaveBeenCalledWith({ code: 'CLI0100', name: 'SOCAMAR', type: 'intermediaire' });
  });

  it('generates the code when an empty code is sent', async () => {
    const clients = chain({ firsts: [undefined, { max: 4 }], returning: [{ id: 1 }] });
    mockTables({ clients });

    await clientModel.create({ code: '', name: 'SOCAMAR' });

    expect(clients.insert.mock.calls[0][0].code).toBe('CLI0005');
  });

  it.each([
    ['+237 699 00 11 22', '+237699001122'],
    ['00237 699 00 11 22', '+237699001122'],
    ['237699001122', '+237699001122'],
    ['(+237) 677-00-11-22', '+237677001122'],
    ['222 42 12 34', '+237222421234'],
    ['+33 6 12 34 56 78', '+33612345678'],
  ])('converts "%s" to %s (phone and phone_2)', async (input, expected) => {
    const clients = chain({ firsts: [undefined, { max: 0 }], returning: [{ id: 1 }] });
    mockTables({ clients });

    await clientModel.create({ name: 'SOCAMAR', phone: '650000000', phone_2: input });

    expect(clients.insert.mock.calls[0][0]).toMatchObject({ phone: '+237650000000', phone_2: expected });
  });

  it.each([
    ['12', 'phone', 'Numéro de téléphone'],
    ['abc', 'phone', 'Numéro de téléphone'],
    ['6'.repeat(25), 'phone_2', 'Second numéro'],
  ])('rejects the unreadable number "%s" in %s with 400', async (input, field, label) => {
    const data = { name: 'SOCAMAR', phone: '699001122', [field]: input };

    await expect(clientModel.create(data)).rejects.toMatchObject({
      status: 400,
      message: `${label} invalide : "${input}". Formats acceptés : +237 699 00 11 22, 699 00 11 22 ou 00237 699 00 11 22.`,
    });
    expect(db).not.toHaveBeenCalled();
  });

  it('stores empty phones and email as null (clients_phone_2_check)', async () => {
    const clients = chain({ firsts: [undefined, { max: 0 }], returning: [{ id: 1 }] });
    mockTables({ clients });

    await clientModel.create({ name: 'SOCAMAR', phone: '', phone_2: '  ', email: '' });

    expect(clients.insert.mock.calls[0][0]).toMatchObject({ phone: null, phone_2: null, email: null });
  });

  it('rejects a second phone without a first one with 400', async () => {
    await expect(clientModel.create({ name: 'SOCAMAR', phone: '', phone_2: '699001122' })).rejects.toMatchObject({
      status: 400,
      message: 'Le second numéro nécessite un premier numéro.',
    });
    expect(db).not.toHaveBeenCalled();
  });

  it('rejects two spellings of the same number with 400', async () => {
    await expect(clientModel.create({ name: 'SOCAMAR', phone: '699 00 11 22', phone_2: '+237699001122' })).rejects.toMatchObject({
      status: 400,
      message: 'Le second numéro doit être différent du premier.',
    });
  });

  it('rejects a missing or blank name with 400', async () => {
    await expect(clientModel.create({ name: '   ' })).rejects.toMatchObject({
      status: 400,
      message: 'Le nom du client est obligatoire.',
    });
    expect(db).not.toHaveBeenCalled();
  });

  it('rejects an unknown type with 400', async () => {
    await expect(clientModel.create({ name: 'SOCAMAR', type: 'partenaire' })).rejects.toMatchObject({ status: 400 });
    expect(db).not.toHaveBeenCalled();
  });

  it('rejects a name already used with 409', async () => {
    const clients = chain({ firsts: [{ id: 4, name: 'SOCAMAR' }] });
    mockTables({ clients });

    await expect(clientModel.create({ name: 'SOCAMAR' })).rejects.toMatchObject({
      status: 409,
      message: 'Le nom de client "SOCAMAR" est déjà utilisé.',
    });
    expect(clients.insert).not.toHaveBeenCalled();
  });

  it('rejects a provided code already used with 409', async () => {
    const clients = chain({ firsts: [undefined, { id: 4, code: 'CLI0004' }] });
    mockTables({ clients });

    await expect(clientModel.create({ code: 'CLI0004', name: 'SOCAMAR' })).rejects.toMatchObject({
      status: 409,
      message: 'Le code client "CLI0004" est déjà utilisé.',
    });
    expect(clients.insert).not.toHaveBeenCalled();
  });
});

describe('update', () => {
  const CURRENT = { id: 7, name: 'SOCAMAR', phone: '+237699001122', phone_2: '+237677001122' };

  it('checks the name against the other clients and normalizes the phone', async () => {
    const updated = { id: 7, name: 'SOCAMAR SA' };
    // 1) client actuel, 2) nom libre
    const clients = chain({ firsts: [CURRENT, undefined], returning: [updated] });
    mockTables({ clients });

    const result = await clientModel.update(7, { name: 'SOCAMAR SA', phone: '650 00 00 00' });

    expect(clients.whereRaw).toHaveBeenCalledWith('lower(name) = lower(?)', ['SOCAMAR SA']);
    expect(clients.whereNot).toHaveBeenCalledWith({ id: 7 });
    expect(clients.update).toHaveBeenCalledWith({ name: 'SOCAMAR SA', phone: '+237650000000' });
    expect(result).toEqual(updated);
  });

  it('does not check the name when it is not changed', async () => {
    const clients = chain({ firsts: [CURRENT], returning: [{ id: 7 }] });
    mockTables({ clients });

    await clientModel.update(7, { city: 'Douala' });

    expect(clients.first).toHaveBeenCalledTimes(1);
    expect(clients.whereRaw).not.toHaveBeenCalled();
    expect(clients.update).toHaveBeenCalledWith({ city: 'Douala' });
  });

  it('rejects a name used by another client with 409', async () => {
    const clients = chain({ firsts: [CURRENT, { id: 4, name: 'PULLMAN' }] });
    mockTables({ clients });

    await expect(clientModel.update(7, { name: 'PULLMAN' })).rejects.toMatchObject({ status: 409 });
    expect(clients.update).not.toHaveBeenCalled();
  });

  it('returns undefined (404) before checking uniqueness when the client does not exist', async () => {
    const clients = chain({ firsts: [undefined] });
    mockTables({ clients });

    await expect(clientModel.update(999, { name: 'PULLMAN' })).resolves.toBeUndefined();
    expect(clients.whereRaw).not.toHaveBeenCalled();
    expect(clients.update).not.toHaveBeenCalled();
  });

  it('rejects a blank name with 400', async () => {
    await expect(clientModel.update(7, { name: '' })).rejects.toMatchObject({ status: 400 });
    expect(db).not.toHaveBeenCalled();
  });

  it('rejects a code used by another client with 409', async () => {
    const clients = chain({ firsts: [CURRENT, { id: 4, code: 'CLI0004' }] });
    mockTables({ clients });

    await expect(clientModel.update(7, { code: 'CLI0004' })).rejects.toMatchObject({ status: 409 });
  });

  it('rejects an unknown type with 400', async () => {
    await expect(clientModel.update(7, { type: 'partenaire' })).rejects.toMatchObject({ status: 400 });
  });

  it('refuses to clear the first phone while a second one remains', async () => {
    const clients = chain({ firsts: [CURRENT] });
    mockTables({ clients });

    await expect(clientModel.update(7, { phone: null })).rejects.toMatchObject({
      status: 400,
      message: 'Le second numéro nécessite un premier numéro.',
    });
    expect(clients.update).not.toHaveBeenCalled();
  });

  it('accepts clearing both phones together', async () => {
    const clients = chain({ firsts: [CURRENT], returning: [{ id: 7 }] });
    mockTables({ clients });

    await clientModel.update(7, { phone: '', phone_2: '' });

    expect(clients.update).toHaveBeenCalledWith({ phone: null, phone_2: null });
  });

  it('rejects a second phone equal to the current first one', async () => {
    mockTables({ clients: chain({ firsts: [CURRENT] }) });

    // "699 00 11 22" est le numéro actuel "+237699001122" écrit autrement.
    await expect(clientModel.update(7, { phone_2: '699 00 11 22' })).rejects.toMatchObject({
      status: 400,
      message: 'Le second numéro doit être différent du premier.',
    });
  });
});

describe('remove', () => {
  function mockLinks({ client, bookings = 0, containers = 0, sales = 0, files = 0 }) {
    const tables = {
      clients: chain({ firsts: [client] }),
      bookings: chain({ firsts: [{ count: String(bookings) }] }),
      containers: chain({ firsts: [{ count: String(containers) }] }),
      sales: chain({ firsts: [{ count: String(sales) }] }),
      billing_files: chain({ firsts: [{ count: String(files) }] }),
    };
    mockTables(tables);
    return tables;
  }

  it('deletes a client without linked rows and returns it', async () => {
    const client = { id: 7, name: 'SOCAMAR' };
    const tables = mockLinks({ client });

    const result = await clientModel.remove(7);

    ['bookings', 'containers', 'sales', 'billing_files'].forEach((table) => {
      expect(tables[table].where).toHaveBeenCalledWith({ client_id: 7 });
    });
    // Un conteneur désigne aussi le client comme destinataire.
    expect(tables.containers.orWhere).toHaveBeenCalledWith({ consignee_client_id: 7 });
    expect(tables.clients.del).toHaveBeenCalled();
    expect(result).toEqual(client);
  });

  it('refuses with 409 when bookings are linked to the client', async () => {
    const tables = mockLinks({ client: { id: 7, name: 'SOCAMAR' }, bookings: 3 });

    await expect(clientModel.remove(7)).rejects.toMatchObject({
      status: 409,
      message: 'Impossible de supprimer le client "SOCAMAR" : 3 booking(s) associé(s).',
    });
    expect(tables.clients.del).not.toHaveBeenCalled();
  });

  it('lists every kind of linked row in the 409 message', async () => {
    mockLinks({ client: { id: 7, name: 'SOCAMAR' }, containers: 2, sales: 1 });

    await expect(clientModel.remove(7)).rejects.toMatchObject({
      status: 409,
      message: 'Impossible de supprimer le client "SOCAMAR" : 2 conteneur(s), 1 vente(s) associé(s).',
    });
  });

  it('refuses with 409 when billing files (DEB) belong to the client, cancelled ones included', async () => {
    mockLinks({ client: { id: 7, name: 'SOCAMAR' }, files: 2 });

    await expect(clientModel.remove(7)).rejects.toMatchObject({
      status: 409,
      message: 'Impossible de supprimer le client "SOCAMAR" : 2 dossier(s) de facturation associé(s).',
    });
  });

  it('returns null when the client does not exist', async () => {
    const tables = mockLinks({ client: undefined });

    await expect(clientModel.remove(999)).resolves.toBeNull();
    expect(tables.bookings.count).not.toHaveBeenCalled();
    expect(tables.clients.del).not.toHaveBeenCalled();
  });
});

describe('findPaginated', () => {
  // Deux requêtes parallèles sur db('clients') : le COUNT puis la page.
  function mockPage({ count, rows }) {
    const builder = (result) => {
      const qb = {
        where: jest.fn((arg) => {
          if (typeof arg === 'function') arg(qb);
          return qb;
        }),
        whereILike: jest.fn().mockReturnThis(),
        orWhereILike: jest.fn().mockReturnThis(),
        count: jest.fn().mockReturnThis(),
        first: jest.fn().mockResolvedValue(result),
        select: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        offset: jest.fn().mockResolvedValue(result),
      };
      return qb;
    };
    const countQuery = builder({ count: String(count) });
    const dataQuery = builder(rows);
    db.mockReturnValueOnce(countQuery).mockReturnValueOnce(dataQuery);
    return { countQuery, dataQuery };
  }

  it('returns the first page of 10 by default, ordered by code', async () => {
    const rows = [{ id: 1, code: 'CLI0001' }];
    const { countQuery, dataQuery } = mockPage({ count: 52, rows });

    const result = await clientModel.findPaginated();

    expect(countQuery.where).not.toHaveBeenCalled();
    expect(dataQuery.orderBy).toHaveBeenCalledWith('code', 'asc');
    expect(dataQuery.limit).toHaveBeenCalledWith(10);
    expect(dataQuery.offset).toHaveBeenCalledWith(0);
    expect(result).toEqual({ data: rows, pagination: { page: 1, limit: 10, total: 52, totalPages: 6 } });
  });

  it('computes the offset from page and limit', async () => {
    const { dataQuery } = mockPage({ count: 52, rows: [] });

    const result = await clientModel.findPaginated({ page: 3, limit: 10 });

    expect(dataQuery.limit).toHaveBeenCalledWith(10);
    expect(dataQuery.offset).toHaveBeenCalledWith(20);
    expect(result.pagination).toEqual({ page: 3, limit: 10, total: 52, totalPages: 6 });
  });

  it('applies the type filter and searches name OR code on both queries', async () => {
    const { countQuery, dataQuery } = mockPage({ count: 1, rows: [] });

    await clientModel.findPaginated({ type: 'intermediaire', search: 'PULL' });

    [countQuery, dataQuery].forEach((qb) => {
      expect(qb.where).toHaveBeenCalledWith('type', 'intermediaire');
      expect(qb.whereILike).toHaveBeenCalledWith('name', '%PULL%');
      expect(qb.orWhereILike).toHaveBeenCalledWith('code', '%PULL%');
    });
  });

  it('escapes the LIKE wildcards of the search', async () => {
    const { dataQuery } = mockPage({ count: 0, rows: [] });

    // Saisie : 50%_a\b
    await clientModel.findPaginated({ search: '50%_a\\b' });

    expect(dataQuery.whereILike).toHaveBeenCalledWith('name', '%50\\%\\_a\\\\b%');
  });

  it('returns 0 pages when nothing matches', async () => {
    mockPage({ count: 0, rows: [] });

    const result = await clientModel.findPaginated({ search: 'INCONNU' });

    expect(result.pagination).toEqual({ page: 1, limit: 10, total: 0, totalPages: 0 });
  });
});

describe('countBookings', () => {
  it('counts every booking of the client, soft-deleted ones included', async () => {
    const bookings = chain({ firsts: [{ count: '4' }] });
    mockTables({ bookings });

    await expect(clientModel.countBookings(7)).resolves.toBe(4);
    expect(bookings.where).toHaveBeenCalledWith({ client_id: 7 });
  });
});

describe('findDetail', () => {
  it('returns the client with its bookings count, deleted bookings counted apart', async () => {
    const bookings = chain({ firsts: [{ total: '3', deleted: '1' }] });
    mockTables({ clients: chain({ firsts: [{ id: 7, name: 'SOCAMAR' }] }), bookings });

    await expect(clientModel.findDetail(7)).resolves.toEqual({
      id: 7,
      name: 'SOCAMAR',
      bookings_count: 3,
      deleted_bookings_count: 1,
    });
    expect(bookings.where).toHaveBeenCalledWith({ client_id: 7 });
    expect(db.raw).toHaveBeenCalledWith('COUNT(*) FILTER (WHERE deleted_at IS NOT NULL) AS deleted');
  });

  it('returns null without counting when the client does not exist', async () => {
    const bookings = chain();
    mockTables({ clients: chain({ firsts: [undefined] }), bookings });

    await expect(clientModel.findDetail(999)).resolves.toBeNull();
    expect(bookings.first).not.toHaveBeenCalled();
  });
});

describe('identité légale', () => {
  it('stores an empty NIU, RCCM or CNI as null', async () => {
    // 1) nom libre, 2) code libre
    const clients = chain({ firsts: [undefined, undefined], returning: [{ id: 1 }] });
    mockTables({ clients });

    await clientModel.create({ name: 'KREW', code: 'CLI0100', niu: '', rccm: '', cni_number: '' });

    expect(clients.insert).toHaveBeenCalledWith(expect.objectContaining({ niu: null, rccm: null, cni_number: null }));
  });

  it('refuses a NIU already given to another client, naming it', async () => {
    // 1) nom libre, 2) code libre, 3) NIU déjà pris
    const clients = chain({ firsts: [undefined, undefined, { name: 'SOCAMAR' }] });
    mockTables({ clients });

    await expect(
      clientModel.create({ name: 'KREW', code: 'CLI0100', niu: 'M012345678901A' })
    ).rejects.toMatchObject({ status: 409, message: 'Le NIU M012345678901A est déjà attribué au client « SOCAMAR ».' });
    expect(clients.insert).not.toHaveBeenCalled();
  });

  it('checks the NIU against the other clients only when it changes', async () => {
    // 1) client existant, 2) NIU libre (autres clients)
    const clients = chain({ firsts: [{ id: 7 }, undefined], returning: [{ id: 7, niu: 'M012345678901A' }] });
    mockTables({ clients });

    await clientModel.update(7, { niu: 'M012345678901A' });

    expect(clients.whereNot).toHaveBeenCalledWith({ id: 7 });
  });
});
