const { checkProductionEnv } = require('../productionEnv');

// Valeurs fictives : aucune vraie donnée de connexion.
const SECRET = 'f'.repeat(44);
const DB_PASSWORD = 'mot-de-passe-fictif';
const VALID = {
  JWT_SECRET: SECRET,
  DATABASE_URL: `postgresql://postgres.abc:${DB_PASSWORD}@aws-0-eu-west-1.pooler.supabase.com:5432/postgres`,
  APP_PUBLIC_URL: 'https://fortrans-sa.netlify.app',
};

const problemsWith = (overrides) => checkProductionEnv({ ...VALID, ...overrides });

describe('checkProductionEnv', () => {
  it('accepts a complete production configuration', () => {
    expect(checkProductionEnv(VALID)).toEqual([]);
    expect(problemsWith({ CORS_ORIGINS: 'https://fortrans-sa.netlify.app/, https://autre.example.org', DB_POOL_MAX: '5', TRUST_PROXY: '1' })).toEqual([]);
  });

  it('requires a long JWT_SECRET (a short one can be guessed)', () => {
    expect(problemsWith({ JWT_SECRET: undefined })).toEqual([expect.stringContaining('JWT_SECRET')]);
    expect(problemsWith({ JWT_SECRET: '   ' })).toEqual([expect.stringContaining('JWT_SECRET')]);
    expect(problemsWith({ JWT_SECRET: 'court' })).toEqual([expect.stringMatching(/JWT_SECRET.*32/)]);
  });

  it('requires a PostgreSQL DATABASE_URL', () => {
    expect(problemsWith({ DATABASE_URL: '' })).toEqual([expect.stringContaining('DATABASE_URL')]);
    expect(problemsWith({ DATABASE_URL: 'pas une adresse' })).toEqual([expect.stringContaining('DATABASE_URL')]);
    expect(problemsWith({ DATABASE_URL: 'mysql://u:p@host:3306/db' })).toEqual([expect.stringContaining('DATABASE_URL')]);
    expect(problemsWith({ DATABASE_URL: 'postgres://u:p@host:5432/db' })).toEqual([]);
  });

  it('refuses sslmode in DATABASE_URL: it would override the SSL setting of knexfile and break the connection', () => {
    const problems = problemsWith({ DATABASE_URL: `${VALID.DATABASE_URL}?sslmode=require` });

    expect(problems).toEqual([expect.stringMatching(/DATABASE_URL.*sslmode/)]);
  });

  it('requires an https APP_PUBLIC_URL: it is printed in the QR codes of invoices and exit documents', () => {
    expect(problemsWith({ APP_PUBLIC_URL: undefined })).toEqual([expect.stringContaining('APP_PUBLIC_URL')]);
    expect(problemsWith({ APP_PUBLIC_URL: 'http://fortrans-sa.netlify.app' })).toEqual([expect.stringMatching(/APP_PUBLIC_URL.*https/)]);
    expect(problemsWith({ APP_PUBLIC_URL: 'https://' })).toEqual([expect.stringContaining('APP_PUBLIC_URL')]);
  });

  it('checks each CORS origin: an https origin, without path (the browser sends the origin alone)', () => {
    expect(problemsWith({ CORS_ORIGINS: 'https://fortrans-sa.netlify.app/app' })).toEqual([expect.stringContaining('CORS_ORIGINS')]);
    expect(problemsWith({ CORS_ORIGINS: 'fortrans-sa.netlify.app' })).toEqual([expect.stringContaining('CORS_ORIGINS')]);
    expect(problemsWith({ CORS_ORIGINS: 'http://fortrans-sa.netlify.app' })).toEqual([expect.stringContaining('CORS_ORIGINS')]);
    expect(problemsWith({ CORS_ORIGINS: ' , ' })).toEqual([]);
  });

  it('checks DB_POOL_MAX when it is set', () => {
    ['0', '-1', '2.5', 'abc', '51'].forEach((value) => {
      expect(problemsWith({ DB_POOL_MAX: value })).toEqual([expect.stringContaining('DB_POOL_MAX')]);
    });
    expect(problemsWith({ DB_POOL_MAX: '' })).toEqual([]);
  });

  it('lists every problem at once, never showing a secret value', () => {
    const problems = checkProductionEnv({
      JWT_SECRET: 'Zq9-fictif',
      DATABASE_URL: `${VALID.DATABASE_URL}?sslmode=require`,
      APP_PUBLIC_URL: 'http://localhost:5173',
    });

    expect(problems).toHaveLength(3);
    const text = problems.join('\n');
    expect(text).not.toContain('Zq9-fictif');
    expect(text).not.toContain(DB_PASSWORD);
  });
});
