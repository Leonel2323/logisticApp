jest.mock('../../config/db', () => jest.fn());

const db = require('../../config/db');
const userModel = require('../userModel');

function mockQuery(result) {
  const query = {
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    first: jest.fn().mockResolvedValue(result),
    then: (resolve, reject) => Promise.resolve([result]).then(resolve, reject),
  };
  db.mockReturnValue(query);
  return query;
}

afterEach(() => {
  jest.clearAllMocks();
});

// Seul findByEmail (vérification du mot de passe au login) lit password_hash.
describe('colonnes exposées', () => {
  it.each([
    ['findById', () => userModel.findById(1)],
    ['findAll', () => userModel.findAll()],
  ])('%s never selects password_hash', async (name, call) => {
    const query = mockQuery({ id: 1 });

    await call();

    const columns = query.select.mock.calls[0].flat();
    expect(columns).toEqual(expect.arrayContaining(['id', 'email', 'role']));
    expect(columns).not.toContain('password_hash');
    expect(columns).not.toContain('*');
  });

  it('findByEmail looks the user up by email', async () => {
    const query = mockQuery({ id: 1, password_hash: 'hash' });

    await expect(userModel.findByEmail('admin@example.com')).resolves.toMatchObject({ id: 1 });
    expect(query.where).toHaveBeenCalledWith({ email: 'admin@example.com' });
  });
});

describe('écriture', () => {
  it('create inserts the user and returns the inserted row', async () => {
    const query = { insert: jest.fn().mockReturnThis(), returning: jest.fn().mockResolvedValue([{ id: 3 }]) };
    db.mockReturnValue(query);
    const data = { full_name: 'Test Exemple', email: 'nouveau@example.com', password_hash: 'hash', role: 'operator' };

    await expect(userModel.create(data)).resolves.toEqual({ id: 3 });
    expect(query.insert).toHaveBeenCalledWith(data);
  });

  it('update never returns password_hash (same columns as findById)', async () => {
    const query = { where: jest.fn().mockReturnThis(), update: jest.fn().mockReturnThis(), returning: jest.fn().mockResolvedValue([{ id: 3 }]) };
    db.mockReturnValue(query);

    await expect(userModel.update(3, { full_name: 'Nouveau Nom' })).resolves.toEqual({ id: 3 });

    const columns = query.returning.mock.calls[0][0];
    expect(columns).toEqual(expect.arrayContaining(['id', 'email', 'role']));
    expect(columns).not.toContain('password_hash');
    expect(columns).not.toContain('*');
  });

  it('remove deletes the user by id', async () => {
    const query = { where: jest.fn().mockReturnThis(), del: jest.fn().mockResolvedValue(1) };
    db.mockReturnValue(query);

    await expect(userModel.remove(3)).resolves.toBe(1);
    expect(query.where).toHaveBeenCalledWith({ id: 3 });
  });
});
