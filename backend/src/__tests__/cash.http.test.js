// Caisse en ajout seul, de bout en bout : routes → validation → cashService → model (simulé).
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () => jest.fn(() => {
  throw new Error('Accès base inattendu');
}));
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({ findById: jest.fn() }));
jest.mock('../models/cashTransactionModel', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  getBalance: jest.fn(),
  lockLedger: jest.fn(),
  findByIdForUpdate: jest.fn(),
  findReversalOf: jest.fn(),
  append: jest.fn(),
}));
jest.mock('../services/auditService', () => ({
  record: jest.fn(async (req, spec, work) => work('trx')),
  logSafely: jest.fn(async () => {}),
}));

const request = require('supertest');
const app = require('../app');
const userModel = require('../models/userModel');
const cashModel = require('../models/cashTransactionModel');
const audit = require('../services/auditService');
const { generateToken } = require('../services/authService');
const { clearUserCache } = require('../services/currentUserService');

const account = (id, role) => ({ id, email: `compte${id}@example.com`, role, is_active: true, can_import: false, must_change_password: false });
const ACCOUNTS = { 1: account(1, 'admin'), 2: account(2, 'supervisor'), 3: account(3, 'viewer') };
const token = (id) => `Bearer ${generateToken({ id })}`;

beforeEach(() => {
  jest.clearAllMocks();
  clearUserCache();
  userModel.findById.mockImplementation(async (id) => ACCOUNTS[id]);
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  console.error.mockRestore();
});

const ENTRY = { transaction_type: 'IN', amount: 250000, transaction_date: '2026-10-09', description: 'Règlement client', reference: 'REC-0007' };

describe('POST /cash-transactions', () => {
  it('enregistre l\'écriture avec son auteur ; le solde vient du serveur ; journalisée', async () => {
    cashModel.append.mockImplementation(async (data) => ({ id: 7, ...data, amount: '250000.00', balance_after: '250000.00', negative: false }));

    const res = await request(app)
      .post('/api/cash-transactions')
      .set('Authorization', token(2))
      .send({ ...ENTRY, balance_after: 999999999, created_by: 1 });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ id: 7, amount: '250000.00', balance_after: '250000.00', created_by: 2 });
    expect(res.body.data).not.toHaveProperty('negative');
    expect(cashModel.append).toHaveBeenCalledWith({ ...ENTRY, created_by: 2 }, 'trx');
    const [, spec] = audit.record.mock.calls[0];
    expect(spec).toMatchObject({ action: 'cash.create', resource: 'cash' });
  });

  it('409 si une sortie dépasse le solde', async () => {
    cashModel.append.mockResolvedValue({ id: 8, balance_after: '-10.00', negative: true });

    const res = await request(app)
      .post('/api/cash-transactions')
      .set('Authorization', token(2))
      .send({ ...ENTRY, transaction_type: 'OUT', amount: 10 });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Solde de caisse insuffisant pour cette sortie.');
  });

  it('400 pour un montant invalide ; 403 pour le viewer', async () => {
    const invalid = await request(app).post('/api/cash-transactions').set('Authorization', token(2)).send({ ...ENTRY, amount: 10.005 });
    const viewer = await request(app).post('/api/cash-transactions').set('Authorization', token(3)).send(ENTRY);

    expect(invalid.status).toBe(400);
    expect(viewer.status).toBe(403);
    expect(cashModel.append).not.toHaveBeenCalled();
  });
});

describe('POST /cash-transactions/:id/reverse', () => {
  it('crée la contre-écriture, journalisée avec le motif', async () => {
    cashModel.findByIdForUpdate.mockResolvedValue({ id: 7, transaction_type: 'IN', amount: '250000.00', reversal_of: null, reference: 'REC-0007' });
    cashModel.findReversalOf.mockResolvedValue(undefined);
    cashModel.append.mockImplementation(async (data) => ({ id: 9, ...data, balance_after: '0.00', negative: false }));

    const res = await request(app)
      .post('/api/cash-transactions/7/reverse')
      .set('Authorization', token(1))
      .send({ reason: 'Encaissement saisi deux fois' });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ id: 9, transaction_type: 'OUT', amount: '250000.00', reversal_of: 7, reversal_reason: 'Encaissement saisi deux fois' });
    const [, spec] = audit.record.mock.calls[0];
    expect(spec).toMatchObject({ action: 'cash.reverse', resource: 'cash' });
    expect(spec.details(res.body.data)).toEqual({ reversal_of: 7, amount: '250000.00', reason: 'Encaissement saisi deux fois' });
  });

  it('404 si l\'écriture n\'existe pas ; 400 sans motif ; 409 si déjà contre-passée', async () => {
    cashModel.findByIdForUpdate.mockResolvedValueOnce(undefined);
    const missing = await request(app).post('/api/cash-transactions/99/reverse').set('Authorization', token(1)).send({ reason: 'Erreur de saisie' });

    const noReason = await request(app).post('/api/cash-transactions/7/reverse').set('Authorization', token(1)).send({});

    cashModel.findByIdForUpdate.mockResolvedValueOnce({ id: 7, transaction_type: 'IN', amount: '1.00', reversal_of: null });
    cashModel.findReversalOf.mockResolvedValueOnce({ id: 9 });
    const twice = await request(app).post('/api/cash-transactions/7/reverse').set('Authorization', token(1)).send({ reason: 'Erreur de saisie' });

    expect([missing.status, noReason.status, twice.status]).toEqual([404, 400, 409]);
    expect(missing.body.error).toBe('Écriture de caisse introuvable.');
  });
});

describe('lectures', () => {
  it('GET /cash-transactions/balance : solde courant, lisible par le viewer', async () => {
    cashModel.getBalance.mockResolvedValue('1250.75');

    const res = await request(app).get('/api/cash-transactions/balance').set('Authorization', token(3));

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ balance: '1250.75' });
  });

  it('GET /cash-transactions : liste filtrée et paginée', async () => {
    cashModel.findAll.mockResolvedValue({ data: [{ id: 7 }], pagination: { page: 1, limit: 50, total: 1, totalPages: 1 } });

    const res = await request(app).get('/api/cash-transactions?transaction_type=IN&from=2026-10-01').set('Authorization', token(3));

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ transactions: [{ id: 7 }], pagination: expect.any(Object) });
    expect(cashModel.findAll).toHaveBeenCalledWith({ transaction_type: 'IN', from: '2026-10-01', page: 1, limit: 50 });
  });

  it('GET /cash-transactions/:id : 404 en français', async () => {
    cashModel.findById.mockResolvedValue(undefined);

    const res = await request(app).get('/api/cash-transactions/99').set('Authorization', token(1));

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Écriture de caisse introuvable.');
  });
});
