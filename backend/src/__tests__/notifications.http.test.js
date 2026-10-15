// Notifications, de bout en bout : token → compte relu → service (simulé ici ; ses règles sont
// testées dans notificationService.test.js).
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () =>
  jest.fn(() => {
    throw new Error('Accès base inattendu');
  })
);
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({ findById: jest.fn(), findByEmail: jest.fn() }));
jest.mock('../services/auditService', () => ({ logSafely: jest.fn(async () => {}), log: jest.fn(), record: jest.fn() }));
jest.mock('../services/notificationService', () => ({ listFor: jest.fn(), markRead: jest.fn(), markAllRead: jest.fn() }));

const request = require('supertest');
const app = require('../app');
const userModel = require('../models/userModel');
const notificationService = require('../services/notificationService');
const { generateToken } = require('../services/authService');
const { clearUserCache } = require('../services/currentUserService');

const VIEWER = { id: 5, email: 'lecteur@example.com', role: 'viewer', is_active: true, can_import: false, must_change_password: false };
const token = `Bearer ${generateToken({ id: 5, email: 'x@example.com', role: 'admin' })}`;

beforeEach(() => {
  jest.clearAllMocks();
  clearUserCache();
  userModel.findById.mockResolvedValue(VIEWER);
});

describe('GET /api/notifications', () => {
  it('requires a session', async () => {
    const res = await request(app).get('/api/notifications');

    expect(res.status).toBe(401);
    expect(notificationService.listFor).not.toHaveBeenCalled();
  });

  it('answers for any logged-in account, computed for the account read from the database', async () => {
    const payload = { notifications: [], incomplete: false, generated_at: '2026-10-15T10:00:00.000Z' };
    notificationService.listFor.mockResolvedValue(payload);

    const res = await request(app).get('/api/notifications').set('Authorization', token);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: payload, error: null });
    // Le rôle du token (« admin ») est ignoré : seul le compte en base compte.
    expect(notificationService.listFor).toHaveBeenCalledWith(expect.objectContaining({ id: 5, role: 'viewer' }));
  });

  it('never exposes a technical error', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    notificationService.listFor.mockRejectedValue(new Error('select … connection refused'));

    const res = await request(app).get('/api/notifications').set('Authorization', token);

    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Erreur interne du serveur.');
    console.error.mockRestore();
  });
});

describe('POST /api/notifications/read, /read-all (étape 2)', () => {
  const STATE = { notifications: [], unread_count: 0, incomplete: false, generated_at: '2026-10-15T10:00:00.000Z' };

  it('requires a session for every write', async () => {
    const responses = await Promise.all([
      request(app).post('/api/notifications/read').send({ ids: ['a:1'] }),
      request(app).post('/api/notifications/read-all'),
    ]);

    expect(responses.map((res) => res.status)).toEqual([401, 401]);
  });

  it('marks as read for the account read from the database, and answers the new state', async () => {
    notificationService.markRead.mockResolvedValue(STATE);

    const res = await request(app).post('/api/notifications/read').set('Authorization', token).send({ ids: ['compte:75:mot_de_passe', 'compte:75:mot_de_passe'] });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(STATE);
    expect(notificationService.markRead).toHaveBeenCalledWith(expect.objectContaining({ id: 5, role: 'viewer' }), ['compte:75:mot_de_passe']);
  });

  it('marks everything as read', async () => {
    notificationService.markAllRead.mockResolvedValue(STATE);

    const all = await request(app).post('/api/notifications/read-all').set('Authorization', token);

    expect(all.status).toBe(200);
    expect(notificationService.markAllRead).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }));
  });

  it('offers no way back to unread: a read notification stays read', async () => {
    const res = await request(app).post('/api/notifications/unread').set('Authorization', token).send({ ids: ['a:1'] });

    expect(res.status).toBe(404);
  });

  it('refuses malformed identifiers in French, without reaching the service', async () => {
    const res = await request(app).post('/api/notifications/read').set('Authorization', token).send({ ids: ["a:1'; DROP TABLE users;--"] });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Identifiant de notification invalide.');
    expect(notificationService.markRead).not.toHaveBeenCalled();
  });

  it('never lets a client choose whose reads it changes (no user id accepted)', async () => {
    notificationService.markRead.mockResolvedValue(STATE);

    await request(app).post('/api/notifications/read').set('Authorization', token).send({ ids: ['a:1'], user_id: 1 });

    expect(notificationService.markRead).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }), ['a:1']);
  });
});
