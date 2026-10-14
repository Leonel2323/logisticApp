// Véhicules (/api/vehicles) : format des réponses du modèle premium (liste paginée,
// introuvable en français). Le modèle est simulé : aucune connexion à la base.
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () => jest.fn(() => {
  throw new Error('Accès base inattendu dans un test HTTP');
}));
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({ findByEmail: jest.fn(), findById: jest.fn(), create: jest.fn() }));
jest.mock('../models/vehicleModel', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
}));

const request = require('supertest');
const app = require('../app');
const { generateToken } = require('../services/authService');
const userModel = require('../models/userModel');
const vehicleModel = require('../models/vehicleModel');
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

describe('/api/vehicles', () => {
  it('lists a page of vehicles with its pagination', async () => {
    const pagination = { page: 1, limit: 10, total: 1, totalPages: 1 };
    vehicleModel.findAll.mockResolvedValue({ data: [{ id: 7, plate_number: 'TRSRLT0018' }], pagination });

    const res = await request(app).get('/api/vehicles?page=1').set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ vehicles: [{ id: 7, plate_number: 'TRSRLT0018' }], pagination });
    expect(vehicleModel.findAll).toHaveBeenCalledWith(expect.objectContaining({ page: '1' }));
  });

  it('answers 404 in French for an unknown vehicle', async () => {
    vehicleModel.findById.mockResolvedValue(null);

    const res = await request(app).get('/api/vehicles/99').set('Authorization', asViewer);

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Véhicule introuvable.');
  });

  it('answers 404 when updating an unknown vehicle', async () => {
    vehicleModel.update.mockResolvedValue(null);

    const res = await request(app).put('/api/vehicles/99').set('Authorization', asAdmin).send({ status: 'maintenance' });

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Véhicule introuvable.');
  });

  it('answers 404 when deleting an unknown vehicle, 204 otherwise', async () => {
    vehicleModel.remove.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 7 });

    const missing = await request(app).delete('/api/vehicles/99').set('Authorization', asAdmin);
    const deleted = await request(app).delete('/api/vehicles/7').set('Authorization', asAdmin);

    expect(missing.status).toBe(404);
    expect(missing.body.error).toBe('Véhicule introuvable.');
    expect(deleted.status).toBe(204);
  });

  it('passes the business refusal of the model through (409)', async () => {
    vehicleModel.remove.mockRejectedValue(Object.assign(new Error('Ce véhicule est en mission.'), { status: 409 }));

    const res = await request(app).delete('/api/vehicles/7').set('Authorization', asAdmin);

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Ce véhicule est en mission.');
  });
});
