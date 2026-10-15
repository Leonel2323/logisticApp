// Carburant, de bout en bout : routes → permission → validation Joi → contrôleur → modèle
// (simulé). Les règles du modèle sont testées dans fuelModel.test.js, celles des schémas
// dans fuelValidation.test.js ; ici : l'ordre des routes, les droits et le câblage.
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
jest.mock('../models/fuelModel', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  getStats: jest.fn(),
  getStatsByVehicle: jest.fn(),
  detectAnomalies: jest.fn(),
  getStations: jest.fn(),
  exportRows: jest.fn(),
}));

const request = require('supertest');
const app = require('../app');
const userModel = require('../models/userModel');
const fuelModel = require('../models/fuelModel');
const { generateToken } = require('../services/authService');
const { clearUserCache } = require('../services/currentUserService');

const ROLES = { 1: 'admin', 2: 'supervisor', 3: 'operator', 4: 'viewer' };
const token = (id) => `Bearer ${generateToken({ id, email: 'x@example.com', role: 'admin' })}`;
const asAdmin = token(1);
const asSupervisor = token(2);
const asOperator = token(3);
const asViewer = token(4);

const PAGE = { data: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } };
const TRANSACTION = { id: 31, vehicle_id: 7, vehicle: { id: 7, plate_number: 'TRSRLT0018' }, anomalies: [{ code: 'prix_litre_eleve' }] };

let server;
beforeAll(() => {
  server = app.listen(0);
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  jest.clearAllMocks();
  clearUserCache();
  userModel.findById.mockImplementation(async (id) =>
    ROLES[id]
      ? { id, email: `compte${id}@example.com`, role: ROLES[id], is_active: true, can_import: false, must_change_password: false }
      : null
  );
  jest.useFakeTimers({ now: new Date('2026-10-15T10:00:00Z'), doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('route order: fixed paths are not read as an id', () => {
  it('GET /api/fuel/stats reaches the KPIs', async () => {
    fuelModel.getStats.mockResolvedValue({ count: 0, anomalies_count: 0 });

    const res = await request(server).get('/api/fuel/stats').set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(fuelModel.getStats).toHaveBeenCalledWith({});
  });

  it('GET /api/fuel/stats/vehicle/7 reaches the vehicle KPIs with 12 months by default', async () => {
    fuelModel.getStatsByVehicle.mockResolvedValue({ vehicle: { id: 7 }, monthly: [] });

    const res = await request(server).get('/api/fuel/stats/vehicle/7').set('Authorization', asOperator);

    expect(res.status).toBe(200);
    expect(fuelModel.getStatsByVehicle).toHaveBeenCalledWith(7, { months: 12 });
  });

  it('GET /api/fuel/anomalies reaches the anomaly list', async () => {
    fuelModel.detectAnomalies.mockResolvedValue(PAGE);

    const res = await request(server).get('/api/fuel/anomalies').set('Authorization', asSupervisor);

    expect(res.status).toBe(200);
    expect(fuelModel.detectAnomalies).toHaveBeenCalledWith(null, { page: 1, limit: 10 });
  });
});

describe('permissions', () => {
  it.each([
    ['operator', asOperator],
    ['viewer', asViewer],
  ])('refuses the anomaly list to the %s (403 before any validation)', async (_role, auth) => {
    const res = await request(server).get('/api/fuel/anomalies?limit=999').set('Authorization', auth);

    expect(res.status).toBe(403);
    expect(fuelModel.detectAnomalies).not.toHaveBeenCalled();
  });

  it('lets an operator record a refuel, authored by them', async () => {
    fuelModel.create.mockResolvedValue(TRANSACTION);

    const res = await request(server)
      .post('/api/fuel')
      .set('Authorization', asOperator)
      .send({ vehicle_id: 7, quantity_liters: 120, amount: 99600, mileage: 152300, transaction_date: '2026-10-12', created_by: 1 });

    expect(res.status).toBe(201);
    expect(fuelModel.create).toHaveBeenCalledWith(
      { vehicle_id: 7, quantity_liters: 120, amount: 99600, mileage: 152300, transaction_date: '2026-10-12', created_by: 3 },
      'trx'
    );
    expect(res.body.data).not.toHaveProperty('anomalies');
  });

  it('refuses modification to an operator and deletion to a supervisor', async () => {
    const put = await request(server).put('/api/fuel/31').set('Authorization', asOperator).send({ amount: 1 });
    const del = await request(server).delete('/api/fuel/31').set('Authorization', asSupervisor);

    expect([put.status, del.status]).toEqual([403, 403]);
    expect(fuelModel.update).not.toHaveBeenCalled();
    expect(fuelModel.remove).not.toHaveBeenCalled();
  });

  it('shows the anomalies of a transaction to an admin only, not to a viewer', async () => {
    fuelModel.findById.mockResolvedValue(TRANSACTION);

    const admin = await request(server).get('/api/fuel/31').set('Authorization', asAdmin);
    const viewer = await request(server).get('/api/fuel/31').set('Authorization', asViewer);

    expect(admin.body.data.anomalies).toEqual([{ code: 'prix_litre_eleve' }]);
    expect(viewer.body.data).not.toHaveProperty('anomalies');
  });
});

describe('validation (French messages, never reaching the model)', () => {
  it('passes the cleaned filters and the pagination to the model', async () => {
    fuelModel.findAll.mockResolvedValue(PAGE);

    const res = await request(server)
      .get('/api/fuel?vehicle_id=1&station=TOTAL&date_from=2026-04-01&date_to=2026-04-30&page=1&limit=20&unknown=x')
      .set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(fuelModel.findAll).toHaveBeenCalledWith({
      vehicle_id: 1,
      station: 'TOTAL',
      date_from: '2026-04-01',
      date_to: '2026-04-30',
      page: 1,
      limit: 20,
    });
    expect(res.body.data).toEqual({ transactions: [], pagination: PAGE.pagination });
  });

  it('refuses an inverted period', async () => {
    const res = await request(server).get('/api/fuel?date_from=2026-04-30&date_to=2026-04-01').set('Authorization', asViewer);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('La date de début ne peut pas être postérieure à la date de fin.');
    expect(fuelModel.findAll).not.toHaveBeenCalled();
  });

  it('refuses a refuel dated tomorrow', async () => {
    const res = await request(server)
      .post('/api/fuel')
      .set('Authorization', asAdmin)
      .send({ vehicle_id: 7, quantity_liters: 120, amount: 99600, mileage: 152300, transaction_date: '2026-10-16' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('La date de transaction ne peut pas être dans le futur.');
    expect(fuelModel.create).not.toHaveBeenCalled();
  });

  it.each([
    ['/api/fuel/abc', "L'identifiant doit être un nombre."],
    ['/api/fuel/stats/vehicle/abc', "L'identifiant du véhicule doit être un entier positif."],
    ['/api/fuel/stats/vehicle/7?months=36', 'La période doit être comprise entre 1 et 24 mois.'],
  ])('GET %s → 400', async (url, message) => {
    const res = await request(server).get(url).set('Authorization', asViewer);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe(message);
  });

  it('refuses an empty modification', async () => {
    const res = await request(server).put('/api/fuel/31').set('Authorization', asSupervisor).send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Aucune modification à enregistrer.');
  });
});

describe('errors', () => {
  it('turns a business refusal into its French message (409)', async () => {
    fuelModel.create.mockRejectedValue(Object.assign(new Error('Kilométrage incohérent : …'), { status: 409 }));

    const res = await request(server)
      .post('/api/fuel')
      .set('Authorization', asAdmin)
      .send({ vehicle_id: 7, quantity_liters: 120, amount: 99600, mileage: 1, transaction_date: '2026-10-12' });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ success: false, data: null, error: 'Kilométrage incohérent : …' });
  });

  it('never exposes a raw SQL error', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const sqlError = Object.assign(new Error('insert into "fuel_transactions" … violates check constraint'), { code: '23514' });
    fuelModel.create.mockRejectedValue(sqlError);
    fuelModel.findAll.mockRejectedValue(new Error('select * from "x" — connection refused'));

    const check = await request(server)
      .post('/api/fuel')
      .set('Authorization', asAdmin)
      .send({ vehicle_id: 7, quantity_liters: 120, amount: 99600, mileage: 1, transaction_date: '2026-10-12' });
    const crash = await request(server).get('/api/fuel').set('Authorization', asAdmin);

    expect(check.status).toBe(400);
    expect(check.body.error).toBe('Valeur non autorisée par les règles de la base de données.');
    expect(crash.status).toBe(500);
    expect(crash.body.error).toBe('Erreur interne du serveur.');
    console.error.mockRestore();
    console.warn.mockRestore();
  });

  it('returns 404 in French for a missing transaction', async () => {
    fuelModel.remove.mockResolvedValue(null);

    const res = await request(server).delete('/api/fuel/99').set('Authorization', asAdmin);

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Transaction de carburant introuvable.');
  });
});

describe('stations and CSV export', () => {
  it('GET /api/fuel/stations reaches the station list', async () => {
    fuelModel.getStations.mockResolvedValue([{ name: 'Total', count: 2 }]);

    const res = await request(server).get('/api/fuel/stations').set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ stations: [{ name: 'Total', count: 2 }] });
  });

  it('GET /api/fuel/export answers a downloadable CSV with the cleaned filters', async () => {
    fuelModel.exportRows.mockResolvedValue([]);

    const res = await request(server)
      .get('/api/fuel/export?station=TOTAL&date_from=2026-04-01&page=2')
      .set('Authorization', asOperator)
      .set('Origin', 'http://localhost:5173');

    expect(res.status).toBe(200);
    // Le frontend est sur une autre origine : sans cet en-tête, il ne lirait pas le nom du fichier.
    expect(res.headers['access-control-expose-headers']).toBe('Content-Disposition');
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe('attachment; filename="carburant_depuis_2026-04-01.csv"');
    expect(res.text.startsWith('\uFEFFDate;Véhicule;')).toBe(true);
    expect(fuelModel.exportRows).toHaveBeenCalledWith({ station: 'TOTAL', date_from: '2026-04-01' }, { suspiciousOnly: false });
  });

  it('refuses an inverted period on export (400, JSON)', async () => {
    const res = await request(server).get('/api/fuel/export?date_from=2026-04-30&date_to=2026-04-01').set('Authorization', asAdmin);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('La date de début ne peut pas être postérieure à la date de fin.');
  });

  it('refuses the suspicious-only export to an operator', async () => {
    const res = await request(server).get('/api/fuel/export?suspicious=true').set('Authorization', asOperator);

    expect(res.status).toBe(403);
    expect(fuelModel.exportRows).not.toHaveBeenCalled();
  });
});
