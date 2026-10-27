// Langue du compte, de bout en bout : en-tête Accept-Language avant connexion, langue du compte ensuite,
// mon profil, messages d'erreur et de validation traduits. Les règles du catalogue sont testées dans
// locales/__tests__ ; ici : le câblage dans toute la chaîne (token → compte → permission → validation).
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

const request = require('supertest');
const app = require('../app');
const userModel = require('../models/userModel');
const audit = require('../services/auditService');
const { generateToken } = require('../services/authService');
const { clearUserCache } = require('../services/currentUserService');

const ACCOUNTS = {
  1: { role: 'admin', language: 'fr' },
  2: { role: 'viewer', language: 'en' },
  3: { role: 'viewer', language: 'fr' },
  4: { role: 'operator', language: 'en', must_change_password: true },
};
const token = (id) => `Bearer ${generateToken({ id, email: 'x@example.com', role: 'admin' })}`;
const account = (id) => ({ id, email: `compte${id}@example.com`, full_name: `Compte ${id}`, is_active: true, can_import: false, must_change_password: false, ...ACCOUNTS[id] });

let server;
beforeAll(() => {
  server = app.listen(0);
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  jest.clearAllMocks();
  clearUserCache();
  userModel.findById.mockImplementation(async (id) => (ACCOUNTS[id] ? account(id) : null));
  userModel.findByEmail.mockResolvedValue(undefined);
});

describe('before signing in: the language of the browser', () => {
  it('answers a failed login in English for a browser that asks for English', async () => {
    const res = await request(server).post('/api/auth/login').set('Accept-Language', 'en-GB,en;q=0.9').send({ email: 'x@example.com', password: 'nimporte' });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ success: false, data: null, error: 'Incorrect email or password.' });
  });

  it('stays in French by default, and for a language the application does not speak', async () => {
    const plain = await request(server).post('/api/auth/login').send({ email: 'x@example.com', password: 'nimporte' });
    const german = await request(server).post('/api/auth/login').set('Accept-Language', 'de-DE').send({ email: 'x@example.com', password: 'nimporte' });

    expect(plain.body.error).toBe('Email ou mot de passe incorrect.');
    expect(german.body.error).toBe('Email ou mot de passe incorrect.');
  });

  it('translates the validation of the login form too', async () => {
    const res = await request(server).post('/api/auth/login').set('Accept-Language', 'en').send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('The email address is required. The password is required.');
  });

  it('translates a missing token, and an unknown route', async () => {
    const missing = await request(server).get('/api/auth/me').set('Accept-Language', 'en');
    expect(missing.body.error).toBe('Authorization header missing or invalid.');

    const unknown = await request(server).get('/api/nimporte-quoi').set('Accept-Language', 'en');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error).toBe('Route not found: GET /api/nimporte-quoi');
  });
});

describe('signed in: the language of the account decides', () => {
  it('returns the language with the account', async () => {
    const english = await request(server).get('/api/auth/me').set('Authorization', token(2));
    const french = await request(server).get('/api/auth/me').set('Authorization', token(3));

    expect(english.body.data.language).toBe('en');
    expect(french.body.data.language).toBe('fr');
  });

  it('refuses in the language of the account, whatever the browser asks', async () => {
    const english = await request(server).post('/api/users').set('Authorization', token(2)).set('Accept-Language', 'fr').send({});
    const french = await request(server).post('/api/users').set('Authorization', token(3)).set('Accept-Language', 'en').send({});

    expect(english.status).toBe(403);
    expect(english.body.error).toBe('Access denied: insufficient permissions.');
    expect(french.body.error).toBe('Accès refusé : permissions insuffisantes.');
  });

  it('translates the password-change obligation', async () => {
    const res = await request(server).get('/api/clients').set('Authorization', token(4));

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('You must change your password before continuing.');
  });

  it('translates a business message of the services', async () => {
    // Aucun mot de passe enregistré : le service refuse « le mot de passe actuel est incorrect ».
    userModel.findPasswordHash.mockResolvedValue(undefined);

    const english = await request(server)
      .post('/api/auth/change-password')
      .set('Authorization', token(2))
      .send({ current_password: 'mauvais-mot-de-passe', new_password: 'Un-nouveau-mot-de-passe-2026' });
    const french = await request(server)
      .post('/api/auth/change-password')
      .set('Authorization', token(3))
      .send({ current_password: 'mauvais-mot-de-passe', new_password: 'Un-nouveau-mot-de-passe-2026' });

    expect(english.status).toBe(400);
    expect(english.body.error).toBe('The current password is incorrect.');
    expect(french.body.error).toBe('Le mot de passe actuel est incorrect.');
  });
});

describe('my profile: PATCH /auth/me', () => {
  it('changes the language, recorded in the journal, and answers with the new one', async () => {
    userModel.update.mockResolvedValue({ ...account(3), language: 'en' });

    const res = await request(server).patch('/api/auth/me').set('Authorization', token(3)).send({ language: 'en' });

    expect(res.status).toBe(200);
    expect(res.body.data.language).toBe('en');
    expect(userModel.update).toHaveBeenCalledWith(3, { language: 'en' }, 'trx');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 3, action: 'user.profile_update', details: { before: { language: 'fr' }, after: { language: 'en' } } }),
      'trx'
    );
  });

  it('does nothing when the language is already the one chosen', async () => {
    const res = await request(server).patch('/api/auth/me').set('Authorization', token(2)).send({ language: 'en' });

    expect(res.status).toBe(200);
    expect(userModel.update).not.toHaveBeenCalled();
  });

  it('refuses an unknown language, in the language of the account', async () => {
    const english = await request(server).patch('/api/auth/me').set('Authorization', token(2)).send({ language: 'de' });
    const french = await request(server).patch('/api/auth/me').set('Authorization', token(3)).send({ language: 'de' });

    expect(english.status).toBe(400);
    expect(english.body.error).toBe('The language must be fr (French) or en (English).');
    expect(french.body.error).toBe('La langue doit être fr (français) ou en (anglais).');
    expect(userModel.update).not.toHaveBeenCalled();
  });

  it('refuses an empty change', async () => {
    const res = await request(server).patch('/api/auth/me').set('Authorization', token(2)).send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('No changes to save.');
  });

  it('never lets a user change their role through their profile', async () => {
    userModel.update.mockResolvedValue({ ...account(3), language: 'en' });
    const res = await request(server).patch('/api/auth/me').set('Authorization', token(3)).send({ language: 'en', role: 'admin', is_active: false });

    expect(res.status).toBe(200);
    expect(userModel.update).toHaveBeenCalledTimes(1);
    expect(userModel.update.mock.calls[0][1]).toEqual({ language: 'en' });
  });
});
