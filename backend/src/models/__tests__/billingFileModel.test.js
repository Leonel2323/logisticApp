// Dossiers DEB : écritures sur une transaction simulée (aucune base).
jest.mock('../../config/db', () => jest.fn());

const fileModel = require('../billingFileModel');

// Transaction simulée : chaque appel trx(table) renvoie une requête chaînable, résolue avec `rows`.
function fakeTrx(results = {}) {
  const queries = [];
  const trx = jest.fn((table) => {
    const rows = results[table]?.shift() ?? [];
    const query = {
      table,
      where: jest.fn().mockReturnThis(),
      whereIn: jest.fn().mockReturnThis(),
      whereNot: jest.fn().mockReturnThis(),
      join: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      forUpdate: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      del: jest.fn().mockResolvedValue(1),
      returning: jest.fn().mockResolvedValue(rows),
      first: jest.fn().mockResolvedValue(Array.isArray(rows) ? rows[0] : rows),
      then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
    };
    queries.push(query);
    return query;
  });
  trx.raw = jest.fn((sql) => sql);
  trx.queries = queries;
  return trx;
}

describe('replaceContainers', () => {
  it('removes the containers no longer listed and adds the new ones only', async () => {
    const trx = fakeTrx({ billing_file_containers: [[{ container_id: 5 }, { container_id: 6 }]] });
    await expect(fileModel.replaceContainers(12, [6, 7], trx)).resolves.toEqual({ added: [7], removed: [5] });
    const [, removal, insertion] = trx.queries;
    expect(removal.whereIn).toHaveBeenCalledWith('container_id', [5]);
    expect(removal.del).toHaveBeenCalled();
    expect(insertion.insert).toHaveBeenCalledWith([{ file_id: 12, container_id: 7 }]);
  });

  it('writes nothing when the set does not change', async () => {
    const trx = fakeTrx({ billing_file_containers: [[{ container_id: 5 }]] });
    await expect(fileModel.replaceContainers(12, [5], trx)).resolves.toEqual({ added: [], removed: [] });
    expect(trx.queries).toHaveLength(1);
  });
});

describe('findTakenContainers', () => {
  it('only looks at files that are not cancelled, other than the file being changed', async () => {
    const trx = fakeTrx({ 'billing_file_containers as fc': [[{ container_number: 'MSCU1234565', number: 'DEB2600001' }]] });
    await expect(fileModel.findTakenContainers([5], 12, trx)).resolves.toEqual([{ container_number: 'MSCU1234565', number: 'DEB2600001' }]);
    const [query] = trx.queries;
    expect(query.whereIn).toHaveBeenCalledWith('fc.container_id', [5]);
    expect(query.whereNot).toHaveBeenCalledWith('f.status', 'annule');
    expect(query.whereNot).toHaveBeenCalledWith('f.id', 12);
  });

  it('asks nothing for an empty list', async () => {
    const trx = fakeTrx();
    await expect(fileModel.findTakenContainers([], null, trx)).resolves.toEqual([]);
    expect(trx).not.toHaveBeenCalled();
  });
});

describe('lockContainers', () => {
  it('locks the requested containers until the end of the transaction', async () => {
    const trx = fakeTrx({ containers: [[{ id: 5, container_number: 'MSCU1234565', booking_id: 9 }]] });
    await fileModel.lockContainers([5], trx);
    expect(trx.queries[0].forUpdate).toHaveBeenCalled();
  });
});

describe('findLine', () => {
  it('converts the bigint amounts (text from PostgreSQL) into whole numbers once', async () => {
    const trx = fakeTrx({
      'billing_file_lines as l': [[{ id: 3, unit_price: null, estimated_amount: '9000000', actual_amount: '9880593' }]],
    });
    await expect(fileModel.findLine(12, 3, trx)).resolves.toEqual({
      id: 3,
      unit_price: null,
      estimated_amount: 9000000,
      actual_amount: 9880593,
    });
    expect(trx.queries[0].where).toHaveBeenCalledWith({ 'l.id': 3, 'l.file_id': 12 });
  });
});
