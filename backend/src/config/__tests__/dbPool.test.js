const { poolMax, DEFAULT_POOL_MAX, isValidPoolMax } = require('../dbPool');

describe('poolMax', () => {
  it('keeps the historical size (10) when DB_POOL_MAX is not set', () => {
    expect(DEFAULT_POOL_MAX).toBe(10);
    expect(poolMax(undefined)).toBe(10);
    expect(poolMax('')).toBe(10);
    expect(poolMax('  ')).toBe(10);
  });

  it('uses a valid DB_POOL_MAX (whole number from 1 to 50)', () => {
    expect(poolMax('5')).toBe(5);
    expect(poolMax(' 1 ')).toBe(1);
    expect(poolMax('50')).toBe(50);
  });

  it('falls back to the default on an invalid value (the production check refuses to start)', () => {
    ['0', '51', '2.5', 'abc', '-3'].forEach((value) => {
      expect(isValidPoolMax(value)).toBe(false);
      expect(poolMax(value)).toBe(10);
    });
  });
});

describe('knexfile', () => {
  const ORIGINAL = process.env.DB_POOL_MAX;
  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.DB_POOL_MAX;
    else process.env.DB_POOL_MAX = ORIGINAL;
    jest.resetModules();
  });

  it('sizes the pool of both environments from DB_POOL_MAX', () => {
    process.env.DB_POOL_MAX = '5';
    jest.resetModules();
    const config = require('../../../knexfile');

    expect(config.development.pool).toEqual({ min: 0, max: 5 });
    expect(config.production.pool).toEqual({ min: 0, max: 5 });
  });

  it('keeps the production SSL setting (no certificate check against the Supabase pooler)', () => {
    jest.resetModules();
    const config = require('../../../knexfile');

    expect(config.production.connection.ssl).toEqual({ rejectUnauthorized: false });
  });
});
