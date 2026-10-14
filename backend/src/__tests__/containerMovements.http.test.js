// Historique des mouvements (/api/container-movements) : lecture seule. Un mouvement naît
// d'un traitement (mark-processed) et ne change que par son annulation (cancel-processing).
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () => jest.fn(() => {
  throw new Error('Accès base inattendu dans un test HTTP');
}));
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({ findByEmail: jest.fn(), findById: jest.fn(), create: jest.fn() }));
jest.mock('../models/containerMovementModel', () => ({ findAll: jest.fn(), findById: jest.fn() }));

const request = require('supertest');
const app = require('../app');
const { generateToken } = require('../services/authService');
const userModel = require('../models/userModel');
const containerMovementModel = require('../models/containerMovementModel');
const { clearUserCache } = require('../services/currentUserService');

const asAdmin = `Bearer ${generateToken({ id: 1, email: 'admin@example.com', role: 'admin' })}`;
const asViewer = `Bearer ${generateToken({ id: 4, email: 'lecteur@example.com', role: 'viewer' })}`;

const account = (id, role) => ({
  id,
  email: `${role}@example.com`,
  full_name: 'Test Exemple',
  role,
  is_active: true,
  can_import: false,
  must_change_password: false,
});
const ACCOUNTS = { 1: account(1, 'admin'), 4: account(4, 'viewer') };

beforeEach(() => {
  jest.clearAllMocks();
  clearUserCache();
  userModel.findById.mockImplementation(async (id) => ACCOUNTS[id]);
});

describe('/api/container-movements', () => {
  it('401 without authentication', async () => {
    const res = await request(app).get('/api/container-movements');

    expect(res.status).toBe(401);
  });

  it('lists the movements for every connected user, filters converted', async () => {
    containerMovementModel.findAll.mockResolvedValue({ data: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } });

    const res = await request(app)
      .get('/api/container-movements?container_id=5&is_cancelled=false')
      .set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ movements: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } });
    expect(containerMovementModel.findAll).toHaveBeenCalledWith({ container_id: 5, is_cancelled: false, page: 1, limit: 10 });
  });

  it('400 for an invalid filter, without reading the database', async () => {
    const res = await request(app).get('/api/container-movements?movement_type=TRANSIT').set('Authorization', asViewer);

    expect(res.status).toBe(400);
    expect(containerMovementModel.findAll).not.toHaveBeenCalled();
  });

  it('returns one movement, or 404 in French', async () => {
    containerMovementModel.findById.mockResolvedValueOnce({ id: 7 });
    const found = await request(app).get('/api/container-movements/7').set('Authorization', asViewer);
    expect(found.status).toBe(200);
    expect(found.body.data).toEqual({ id: 7 });

    containerMovementModel.findById.mockResolvedValueOnce(null);
    const missing = await request(app).get('/api/container-movements/99').set('Authorization', asViewer);
    expect(missing.status).toBe(404);
    expect(missing.body.error).toBe('Mouvement introuvable.');
  });

  it.each([
    ['post', '/api/container-movements'],
    ['put', '/api/container-movements/7'],
    ['delete', '/api/container-movements/7'],
  ])('%s %s no longer exists, even for an admin (history cannot be rewritten)', async (method, url) => {
    const res = await request(app)[method](url).set('Authorization', asAdmin).send({ movement_type: 'IN' });

    expect(res.status).toBe(404);
  });
});
