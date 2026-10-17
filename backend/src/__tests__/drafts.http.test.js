// Brouillons : bout en bout HTTP (authentification, validation, codes d'erreur), modèle simulé.
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () => jest.fn(() => {
  throw new Error('Accès base inattendu dans un test HTTP');
}));
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({ findByEmail: jest.fn(), findById: jest.fn(), create: jest.fn() }));
jest.mock('../models/draftModel', () => ({
  listForUser: jest.fn(),
  findOwned: jest.fn(),
  countFor: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
}));

const request = require('supertest');
const app = require('../app');
const { generateToken } = require('../services/authService');
const userModel = require('../models/userModel');
const draftModel = require('../models/draftModel');
const { clearUserCache } = require('../services/currentUserService');

const account = (id, role) => ({ id, email: `${role}@example.com`, full_name: 'Test', role, is_active: true, can_import: false, must_change_password: false });
const ACCOUNTS = { 1: account(1, 'admin'), 2: account(2, 'operator'), 4: account(4, 'viewer') };
const as = (id) => `Bearer ${generateToken({ id, email: ACCOUNTS[id].email, role: ACCOUNTS[id].role })}`;

const DRAFT = { resource: 'bookings', label: 'ZU1400003', data: { booking_number: 'ZU1400003', end_date: '' } };

beforeEach(() => {
  jest.clearAllMocks();
  clearUserCache();
  userModel.findById.mockImplementation(async (id) => ACCOUNTS[id]);
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => console.error.mockRestore());

describe('/api/drafts', () => {
  it('401 without authentication', async () => {
    const res = await request(app).get('/api/drafts');
    expect(res.status).toBe(401);
  });

  it('keeps an incomplete booking for its author (201)', async () => {
    draftModel.countFor.mockResolvedValue(0);
    draftModel.create.mockResolvedValue({ id: 3, ...DRAFT });

    const res = await request(app).post('/api/drafts').set('Authorization', as(1)).send(DRAFT);

    expect(res.status).toBe(201);
    expect(draftModel.create).toHaveBeenCalledWith({ userId: 1, ...DRAFT });
    expect(res.body).toEqual({ success: true, data: { id: 3, ...DRAFT }, error: null });
  });

  it('403 for a booking draft by an operator (cannot create bookings)', async () => {
    const res = await request(app).post('/api/drafts').set('Authorization', as(2)).send(DRAFT);

    expect(res.status).toBe(403);
    expect(draftModel.create).not.toHaveBeenCalled();
  });

  it('400 in French for an invalid content', async () => {
    const res = await request(app).post('/api/drafts').set('Authorization', as(1)).send({ ...DRAFT, data: 'texte' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Le contenu du brouillon est invalide.');
  });

  it('404 for the draft of another account, 400 for an invalid id', async () => {
    draftModel.findOwned.mockResolvedValue(undefined);

    const other = await request(app).get('/api/drafts/9').set('Authorization', as(1));
    const invalid = await request(app).get('/api/drafts/abc').set('Authorization', as(1));

    expect(other.status).toBe(404);
    expect(other.body.error).toBe('Brouillon introuvable.');
    expect(invalid.status).toBe(400);
  });

  it('204 when deleting its own draft', async () => {
    draftModel.remove.mockResolvedValue(true);

    const res = await request(app).delete('/api/drafts/3').set('Authorization', as(4));

    expect(res.status).toBe(204);
    expect(draftModel.remove).toHaveBeenCalledWith('3', 4);
  });
});
