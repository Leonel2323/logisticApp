jest.mock('../../models/userModel', () => ({ findById: jest.fn(), findPasswordHash: jest.fn() }));

const userModel = require('../../models/userModel');
const { getActiveUser, getPasswordStamp, invalidateUser, clearUserCache, CACHE_TTL_MS } = require('../currentUserService');
const { passwordStamp } = require('../authService');

const ACTIVE = { id: 7, email: 'operateur@example.com', role: 'operator', is_active: true, can_import: false };

let now;
beforeEach(() => {
  jest.clearAllMocks();
  clearUserCache();
  now = 1_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
});

afterEach(() => {
  Date.now.mockRestore();
});

describe('getActiveUser', () => {
  it('reads the user from the database (role and flags are never taken from the token)', async () => {
    userModel.findById.mockResolvedValue(ACTIVE);

    await expect(getActiveUser(7)).resolves.toEqual(ACTIVE);
    expect(userModel.findById).toHaveBeenCalledWith(7);
  });

  it('returns null for a deactivated or unknown account', async () => {
    userModel.findById.mockResolvedValueOnce({ ...ACTIVE, is_active: false }).mockResolvedValueOnce(undefined);

    await expect(getActiveUser(7)).resolves.toBeNull();
    await expect(getActiveUser(8)).resolves.toBeNull();
  });

  it('caches the user for 30 s to avoid one database round trip per request', async () => {
    userModel.findById.mockResolvedValue(ACTIVE);

    await getActiveUser(7);
    now += CACHE_TTL_MS - 1;
    await getActiveUser(7);
    expect(userModel.findById).toHaveBeenCalledTimes(1);

    now += 2;
    await getActiveUser(7);
    expect(userModel.findById).toHaveBeenCalledTimes(2);
    expect(CACHE_TTL_MS).toBe(30_000);
  });

  it('invalidateUser applies a change at once (role, deactivation, delegation)', async () => {
    userModel.findById.mockResolvedValueOnce(ACTIVE).mockResolvedValueOnce({ ...ACTIVE, is_active: false });

    await expect(getActiveUser(7)).resolves.toEqual(ACTIVE);
    invalidateUser(7);
    await expect(getActiveUser(7)).resolves.toBeNull();
  });

  it('does not share the cache between users', async () => {
    userModel.findById.mockImplementation(async (id) => ({ ...ACTIVE, id }));

    await expect(getActiveUser(7)).resolves.toMatchObject({ id: 7 });
    await expect(getActiveUser(8)).resolves.toMatchObject({ id: 8 });
  });

  it('lets database errors through (500), without caching them', async () => {
    userModel.findById.mockRejectedValueOnce(new Error('connexion perdue')).mockResolvedValueOnce(ACTIVE);

    await expect(getActiveUser(7)).rejects.toThrow('connexion perdue');
    await expect(getActiveUser(7)).resolves.toEqual(ACTIVE);
  });
});

describe('getPasswordStamp', () => {
  it('derives the stamp from the stored hash, cached for 30 s like the account', async () => {
    userModel.findPasswordHash.mockResolvedValue('hash-1');

    await expect(getPasswordStamp(7)).resolves.toBe(passwordStamp('hash-1'));
    await getPasswordStamp(7);
    expect(userModel.findPasswordHash).toHaveBeenCalledTimes(1);
    now += CACHE_TTL_MS + 1;
    await getPasswordStamp(7);
    expect(userModel.findPasswordHash).toHaveBeenCalledTimes(2);
  });

  it('invalidateUser applies a password change at once', async () => {
    userModel.findPasswordHash.mockResolvedValueOnce('hash-1').mockResolvedValueOnce('hash-2');

    await expect(getPasswordStamp(7)).resolves.toBe(passwordStamp('hash-1'));
    invalidateUser(7);
    await expect(getPasswordStamp(7)).resolves.toBe(passwordStamp('hash-2'));
  });

  it('is null for an unknown account', async () => {
    userModel.findPasswordHash.mockResolvedValue(undefined);
    await expect(getPasswordStamp(9)).resolves.toBeNull();
  });
});
