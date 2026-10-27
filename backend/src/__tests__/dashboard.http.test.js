// Tableau de bord, de bout en bout : routes → authentification → permission → validation Joi →
// contrôleur → service (simulé). Les calculs sont testés dans dashboardService.test.js ; ici :
// le câblage, les droits, la validation de la période et le format des réponses.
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
jest.mock('../services/dashboardService', () => ({
  getGlobalStats: jest.fn(),
  getChartsData: jest.fn(),
  getAlerts: jest.fn(),
  getRecentActivity: jest.fn(),
}));

const request = require('supertest');
const app = require('../app');
const userModel = require('../models/userModel');
const dashboardService = require('../services/dashboardService');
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

const STATS = { period: { date_from: '2026-09-20', date_to: '2026-10-19', days: 30 }, last_updated: '2026-10-19T10:00:00.000Z', bookings: { total: 3 } };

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
  dashboardService.getGlobalStats.mockResolvedValue(STATS);
  dashboardService.getChartsData.mockResolvedValue({ ...STATS, ca_evolution_30j: { labels: [], datasets: [{ data: [] }], unit: 'XAF' } });
  dashboardService.getAlerts.mockResolvedValue({ as_of: '2026-10-19', last_updated: STATS.last_updated, counts: {}, total: 0 });
  dashboardService.getRecentActivity.mockResolvedValue({ last_updated: STATS.last_updated });
});

const ENDPOINTS = ['stats', 'charts', 'alerts', 'activity'];

describe('GET /api/dashboard/*', () => {
  it.each(ENDPOINTS)('%s answers { success, data, error } to every role', async (endpoint) => {
    for (const id of [1, 2, 3, 4]) {
      const res = await request(server).get(`/api/dashboard/${endpoint}`).set('Authorization', token(id));
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ success: true, error: null });
      expect(res.body.data.last_updated).toBe(STATS.last_updated);
    }
  });

  it.each(ENDPOINTS)('%s requires a token (401)', async (endpoint) => {
    const res = await request(server).get(`/api/dashboard/${endpoint}`);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ success: false, data: null, error: 'En-tête Authorization manquant ou invalide.' });
  });

  it.each(ENDPOINTS)('%s refuses a deactivated account (401)', async (endpoint) => {
    const res = await request(server).get(`/api/dashboard/${endpoint}`).set('Authorization', token(5));
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Compte désactivé ou introuvable.');
  });

  it.each(ENDPOINTS)('%s refuses an account that must change its password (403)', async (endpoint) => {
    const res = await request(server).get(`/api/dashboard/${endpoint}`).set('Authorization', token(6));
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Vous devez changer votre mot de passe avant de continuer.');
    expect(dashboardService.getAlerts).not.toHaveBeenCalled();
  });

  it('only exposes reads: no write method exists', async () => {
    for (const method of ['post', 'put', 'patch', 'delete']) {
      const res = await request(server)[method]('/api/dashboard/stats').set('Authorization', token(1)).send({});
      expect(res.status).toBe(404);
    }
  });
});

describe('period filters', () => {
  it('passes validated dates and the connected account to the service', async () => {
    await request(server).get('/api/dashboard/stats?date_from=2026-10-01&date_to=2026-10-10').set('Authorization', token(2));

    expect(dashboardService.getGlobalStats).toHaveBeenCalledWith(
      { date_from: '2026-10-01', date_to: '2026-10-10' },
      expect.objectContaining({ id: 2, role: 'supervisor', is_active: true })
    );
  });

  it('passes an empty filter when none is given (30 days chosen by the service)', async () => {
    await request(server).get('/api/dashboard/charts').set('Authorization', token(1));
    expect(dashboardService.getChartsData).toHaveBeenCalledWith({}, expect.objectContaining({ id: 1 }));
  });

  it('never trusts a role sent by the client: only the account read from the database counts', async () => {
    await request(server).get('/api/dashboard/stats?role=admin&user_id=1').set('Authorization', token(4));

    const [filters, user] = dashboardService.getGlobalStats.mock.calls[0];
    expect(filters).toEqual({});
    expect(user.role).toBe('viewer');
  });

  it.each(['stats', 'charts'])('%s rejects a bad period with a French 400 and no computation', async (endpoint) => {
    const res = await request(server).get(`/api/dashboard/${endpoint}?date_from=2026-10-10&date_to=2026-10-01`).set('Authorization', token(1));
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, data: null, error: 'La date de début ne peut pas être postérieure à la date de fin.' });

    const bad = await request(server).get(`/api/dashboard/${endpoint}?date_from=hier`).set('Authorization', token(1));
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('La date de début doit être une date au format AAAA-MM-JJ.');
    expect(dashboardService.getGlobalStats).not.toHaveBeenCalled();
    expect(dashboardService.getChartsData).not.toHaveBeenCalled();
  });

  it('alerts and activity take no filter: a query string is ignored', async () => {
    const res = await request(server).get('/api/dashboard/alerts?date_from=nimporte').set('Authorization', token(1));
    expect(res.status).toBe(200);
    expect(dashboardService.getAlerts).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
  });
});

describe('errors', () => {
  it('relays a business error of the service with its status and message', async () => {
    dashboardService.getGlobalStats.mockRejectedValue(Object.assign(new Error('La période ne peut pas dépasser 366 jours.'), { status: 400 }));
    const res = await request(server).get('/api/dashboard/stats?date_from=2026-01-01').set('Authorization', token(1));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('La période ne peut pas dépasser 366 jours.');
  });

  it.each([
    ['stats', 'getGlobalStats'],
    ['charts', 'getChartsData'],
    ['alerts', 'getAlerts'],
    ['activity', 'getRecentActivity'],
  ])('hides the detail of an unexpected failure of %s (500, French message, no SQL)', async (endpoint, method) => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    dashboardService[method].mockRejectedValue(new Error('select * from fuel_transactions: connexion perdue'));

    const res = await request(server).get(`/api/dashboard/${endpoint}`).set('Authorization', token(1));

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, data: null, error: 'Erreur interne du serveur.' });
    spy.mockRestore();
  });
});
