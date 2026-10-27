// Pilotage opérationnel, de bout en bout : routes → authentification → permission → validation Joi
// → contrôleur → service (simulé). Les calculs sont testés dans dashboardOperationsService.test.js ;
// ici : le câblage, les droits, la validation (période, actualisation) et le format des réponses.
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
jest.mock('../models/userModel', () => ({ findById: jest.fn(), findByEmail: jest.fn() }));
jest.mock('../services/dashboardOperationsService', () => ({
  getOverview: jest.fn(),
  getAlerts: jest.fn(),
  getActivity: jest.fn(),
}));

const request = require('supertest');
const app = require('../app');
const userModel = require('../models/userModel');
const service = require('../services/dashboardOperationsService');
const { generateToken } = require('../services/authService');
const { clearUserCache } = require('../services/currentUserService');

const ACCOUNTS = {
  1: { role: 'admin' },
  2: { role: 'supervisor' },
  3: { role: 'operator' },
  4: { role: 'viewer' },
  5: { role: 'viewer', is_active: false },
  6: { role: 'admin', must_change_password: true },
};
const token = (id) => `Bearer ${generateToken({ id, email: 'x@example.com', role: 'admin' })}`;
const LAST_UPDATED = '2026-10-24T10:00:00.000Z';

let server;
beforeAll(() => {
  server = app.listen(0);
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  jest.clearAllMocks();
  clearUserCache();
  userModel.findById.mockImplementation(async (id) =>
    ACCOUNTS[id]
      ? { id, email: `compte${id}@example.com`, is_active: true, can_import: false, must_change_password: false, ...ACCOUNTS[id] }
      : null
  );
  service.getOverview.mockResolvedValue({ period: { date_from: '2026-09-25', date_to: '2026-10-24', days: 30 }, last_updated: LAST_UPDATED, unavailable: [] });
  service.getAlerts.mockResolvedValue({ as_of: '2026-10-24', last_updated: LAST_UPDATED, unavailable: [], total: 0, alerts: [] });
  service.getActivity.mockResolvedValue({ last_updated: LAST_UPDATED, unavailable: [] });
});

const ENDPOINTS = ['operations', 'operations/alerts', 'operations/activity'];

describe('GET /api/dashboard/operations*', () => {
  it.each(ENDPOINTS)('%s answers { success, data, error } to every role', async (endpoint) => {
    for (const id of [1, 2, 3, 4]) {
      const res = await request(server).get(`/api/dashboard/${endpoint}`).set('Authorization', token(id));
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ success: true, error: null });
      expect(res.body.data.last_updated).toBe(LAST_UPDATED);
    }
  });

  it.each(ENDPOINTS)('%s requires a token (401)', async (endpoint) => {
    const res = await request(server).get(`/api/dashboard/${endpoint}`);
    expect(res.status).toBe(401);
  });

  it.each(ENDPOINTS)('%s refuses a deactivated account (401) and a password to change (403)', async (endpoint) => {
    expect((await request(server).get(`/api/dashboard/${endpoint}`).set('Authorization', token(5))).status).toBe(401);
    expect((await request(server).get(`/api/dashboard/${endpoint}`).set('Authorization', token(6))).status).toBe(403);
    expect(service.getOverview).not.toHaveBeenCalled();
  });

  it('only exposes reads', async () => {
    for (const method of ['post', 'put', 'patch', 'delete']) {
      const res = await request(server)[method]('/api/dashboard/operations').set('Authorization', token(1)).send({});
      expect(res.status).toBe(404);
    }
  });
});

describe('filters', () => {
  it('passes the validated period, the account read from the database and no refresh by default', async () => {
    await request(server).get('/api/dashboard/operations?date_from=2026-10-01&date_to=2026-10-10&role=admin').set('Authorization', token(4));

    expect(service.getOverview).toHaveBeenCalledWith(
      { date_from: '2026-10-01', date_to: '2026-10-10' },
      expect.objectContaining({ id: 4, role: 'viewer' }),
      { fresh: false }
    );
  });

  it.each([
    ['operations', 'getOverview'],
    ['operations/alerts', 'getAlerts'],
    ['operations/activity', 'getActivity'],
  ])('%s: refresh=1 asks for a fresh computation', async (endpoint, method) => {
    await request(server).get(`/api/dashboard/${endpoint}?refresh=1`).set('Authorization', token(3));
    expect(service[method].mock.calls[0].at(-1)).toEqual({ fresh: true });
  });

  it('rejects a bad period or refresh flag with a French 400 and no computation', async () => {
    const order = await request(server).get('/api/dashboard/operations?date_from=2026-10-10&date_to=2026-10-01').set('Authorization', token(1));
    expect(order.status).toBe(400);
    expect(order.body.error).toBe('La date de début ne peut pas être postérieure à la date de fin.');

    const flag = await request(server).get('/api/dashboard/operations/alerts?refresh=peut-etre').set('Authorization', token(1));
    expect(flag.status).toBe(400);
    expect(service.getOverview).not.toHaveBeenCalled();
    expect(service.getAlerts).not.toHaveBeenCalled();
  });

  it('hides an unexpected failure (500, French message)', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    service.getOverview.mockRejectedValue(new Error('select * from containers: connexion perdue'));
    const res = await request(server).get('/api/dashboard/operations').set('Authorization', token(1));
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, data: null, error: 'Erreur interne du serveur.' });
    spy.mockRestore();
  });
});
