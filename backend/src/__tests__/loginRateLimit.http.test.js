// Connexion, de bout en bout : essais limités par compte (e-mail) et par adresse, message traduit ;
// un mot de passe changé ferme les autres sessions, celle qui l'a changé continue avec son nouveau jeton.
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () => {
  const db = jest.fn(() => {
    throw new Error('Accès base inattendu');
  });
  db.transaction = jest.fn((callback) => callback('trx'));
  return db;
});
jest.mock('../services/auditService', () => ({
  record: jest.fn(async (req, spec, work) => work('trx')),
  logSafely: jest.fn(async () => {}),
  log: jest.fn(async () => {}),
}));
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({ findById: jest.fn(), findByEmail: jest.fn(), update: jest.fn(), findPasswordHash: jest.fn() }));

const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../app');
const userModel = require('../models/userModel');
const { LOGIN_LIMITS } = require('../routes/authRoutes');
const { clearUserCache } = require('../services/currentUserService');

const TOO_MANY = 'Trop de tentatives de connexion : patientez quelques minutes, puis réessayez.';

// Toutes les requêtes du fichier partent de la même adresse : 25 essais au total, sous la limite par adresse.
const login = (email, password = 'Mauvais-mot-2026') => request(app).post('/api/auth/login').send({ email, password });

beforeEach(() => {
  jest.clearAllMocks();
  clearUserCache();
  userModel.findByEmail.mockResolvedValue(undefined);
});

describe('POST /api/auth/login — essais limités', () => {
  it('limits the attempts on one account to 10 per 15 minutes, with a French 429', async () => {
    expect(LOGIN_LIMITS.perAccount).toEqual({ max: 10, windowMs: 15 * 60 * 1000 });
    for (let i = 0; i < LOGIN_LIMITS.perAccount.max; i += 1) {
      expect((await login('cible@example.com')).status).toBe(401);
    }
    const blocked = await login('CIBLE@example.com');

    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe(TOO_MANY);
    expect(blocked.headers['retry-after']).toBeDefined();
    // Un autre compte reste accessible.
    expect((await login('autre@example.com')).status).toBe(401);
  });

  it('answers in English for an English browser', async () => {
    for (let i = 0; i < LOGIN_LIMITS.perAccount.max; i += 1) await login('anglais@example.com');
    const blocked = await request(app)
      .post('/api/auth/login')
      .set('Accept-Language', 'en-GB,en;q=0.9')
      .send({ email: 'anglais@example.com', password: 'x' });

    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe('Too many sign-in attempts: wait a few minutes, then try again.');
  });

  it('also limits one address trying many accounts', () => {
    expect(LOGIN_LIMITS.perAddress).toEqual({ max: 30, windowMs: 15 * 60 * 1000 });
  });
});

describe('Mot de passe changé : les autres sessions se ferment', () => {
  const ACCOUNT = { id: 2, email: 'operateur@example.com', role: 'operator', is_active: true, can_import: false, must_change_password: false, language: 'fr' };

  it('keeps the session that changed the password and refuses the older tokens', async () => {
    const oldHash = await bcrypt.hash('Ancien-mot-2026', 4);
    userModel.findByEmail.mockResolvedValue({ ...ACCOUNT, password_hash: oldHash });
    userModel.findById.mockResolvedValue(ACCOUNT);
    let storedHash = oldHash;
    userModel.findPasswordHash.mockImplementation(async () => storedHash);
    userModel.update.mockImplementation(async (id, changes) => {
      storedHash = changes.password_hash;
      return ACCOUNT;
    });

    const first = await login('operateur@example.com', 'Ancien-mot-2026');
    const second = await login('operateur@example.com', 'Ancien-mot-2026');
    expect(first.status).toBe(200);
    const auth = (token) => ({ Authorization: `Bearer ${token}` });
    expect((await request(app).get('/api/auth/me').set(auth(second.body.data.token))).status).toBe(200);

    const changed = await request(app)
      .post('/api/auth/change-password')
      .set(auth(first.body.data.token))
      .send({ current_password: 'Ancien-mot-2026', new_password: 'Nouveau-mot-2026!' });
    expect(changed.status).toBe(200);
    expect(changed.body.data.token).toEqual(expect.any(String));

    const stale = await request(app).get('/api/auth/me').set(auth(second.body.data.token));
    expect(stale.status).toBe(401);
    expect(stale.body.error).toBe('Session expirée : le mot de passe a été changé. Reconnectez-vous.');
    expect((await request(app).get('/api/auth/me').set(auth(changed.body.data.token))).status).toBe(200);
  });
});
