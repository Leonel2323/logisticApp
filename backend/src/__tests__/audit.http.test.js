// Journal d'audit, de bout en bout : chaque action sensible produit une entrée avec
// son auteur, et l'écriture métier reçoit la transaction du journal (même transaction).
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () => jest.fn(() => {
  throw new Error('Accès base inattendu');
}));
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({ findById: jest.fn(), findByEmail: jest.fn() }));
jest.mock('../models/bookingModel', () => ({ create: jest.fn(), update: jest.fn(), remove: jest.fn(), findSnapshot: jest.fn() }));
jest.mock('../models/containerModel', () => ({
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  findForAudit: jest.fn(),
  lockById: jest.fn(),
}));
jest.mock('../services/containerExitService', () => ({
  exitContainer: jest.fn(),
  returnContainer: jest.fn(),
  markTreated: jest.fn(),
  cancelLastExit: jest.fn(),
}));
jest.mock('../models/auditLogModel', () => ({ findAll: jest.fn() }));
// record exécute l'action avec une transaction factice « trx » et retient l'entrée.
jest.mock('../services/auditService', () => ({
  record: jest.fn(async (req, spec, work) => work('trx')),
  logSafely: jest.fn(async () => {}),
  log: jest.fn(),
}));

const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../app');
const userModel = require('../models/userModel');
const bookingModel = require('../models/bookingModel');
const containerModel = require('../models/containerModel');
const containerExitService = require('../services/containerExitService');
const auditLogModel = require('../models/auditLogModel');
const audit = require('../services/auditService');
const { generateToken } = require('../services/authService');
const { clearUserCache } = require('../services/currentUserService');

const account = (id, role) => ({ id, email: `compte${id}@example.com`, role, is_active: true, can_import: false, must_change_password: false });
const ACCOUNTS = { 1: account(1, 'admin'), 2: account(2, 'supervisor'), 3: account(3, 'operator') };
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

/** Dernier appel à audit.record : la spécification et le résultat de l'action. */
async function lastRecord() {
  const [req, spec, work] = audit.record.mock.calls.at(-1);
  const result = await audit.record.mock.results.at(-1).value;
  return { actor: req.user.id, spec, result, details: spec.details ? spec.details(result) : undefined, work };
}

// Sans numéro : l'application l'attribue.
const NEW_BOOKING = { booking_number: 'BK9900001', shipping_company: 'MAERSK', client_id: 5, start_date: '2026-10-01', end_date: '2026-10-31', planned_quantity: 4 };
const NEW_CONTAINER = { container_number: 'TEST0000001', type: '40FT', state: 'PLEIN', booking_id: 10 };

describe('bookings', () => {
  it('création : entrée booking.create, écriture dans la transaction du journal', async () => {
    bookingModel.create.mockResolvedValue({ id: 10, booking_number: 'BK9900001', ...NEW_BOOKING, status: 'en_cours' });

    await request(app).post('/api/bookings').set('Authorization', token(2)).send(NEW_BOOKING);

    const { actor, spec, details } = await lastRecord();
    expect(actor).toBe(2);
    expect(spec).toMatchObject({ action: 'booking.create', resource: 'bookings' });
    expect(details).toMatchObject({ booking_number: 'BK9900001' });
    // Numéro saisi par l'utilisateur ; l'auteur est le compte connecté.
    expect(bookingModel.create).toHaveBeenCalledWith(expect.objectContaining({ booking_number: 'BK9900001', created_by: 2 }), 'trx');
  });

  it('modification : entrée booking.update avec les champs modifiés', async () => {
    bookingModel.findSnapshot.mockResolvedValue({ id: 10, created_by: 2, shipping_company: 'MAERSK' });
    bookingModel.update.mockResolvedValue({ id: 10, shipping_company: 'MSC' });

    await request(app).put('/api/bookings/10').set('Authorization', token(1)).send({ shipping_company: 'MSC' });

    const { spec, details } = await lastRecord();
    expect(spec).toMatchObject({ action: 'booking.update', resource: 'bookings', resourceId: '10' });
    // Ancienne valeur et auteur du booking : la notification à l'auteur en est tirée.
    expect(details).toEqual({ changes: { shipping_company: 'MSC' }, before: { shipping_company: 'MAERSK' }, created_by: 2 });
    expect(bookingModel.update).toHaveBeenCalledWith('10', { shipping_company: 'MSC' }, 'trx');
  });

  it('suppression : entrée booking.delete avec le numéro supprimé', async () => {
    bookingModel.remove.mockResolvedValue({ id: 10, booking_number: 'BK9900001', created_by: 3 });

    await request(app).delete('/api/bookings/10').set('Authorization', token(1));

    const { spec, details } = await lastRecord();
    expect(spec).toMatchObject({ action: 'booking.delete', resourceId: '10' });
    // label et created_by : la notification à l'auteur du booking supprimé.
    expect(details).toEqual({ booking_number: 'BK9900001', label: 'BK9900001', created_by: 3 });
    expect(bookingModel.remove).toHaveBeenCalledWith('10', 'trx');
  });
});

describe('conteneurs', () => {
  it('création, modification, suppression, traitement : une entrée chacun', async () => {
    containerModel.create.mockResolvedValue({ id: 5, ...NEW_CONTAINER });
    containerModel.update.mockResolvedValue({ id: 5, state: 'VIDE' });
    containerModel.remove.mockResolvedValue({ id: 5, container_number: 'TEST0000001' });
    containerExitService.exitContainer.mockResolvedValue({
      container: { id: 5, container_number: 'TEST0000001', movement_id: 31 },
      document: { id: 4, document_number: 'BS-2026-000012', destination_type: 'client', destination_name: 'CAMRAIL', reason: 'livraison', processed: false },
    });

    await request(app).post('/api/containers').set('Authorization', token(3)).send(NEW_CONTAINER);
    expect((await lastRecord()).spec).toMatchObject({ action: 'container.create', resource: 'containers' });
    expect(containerModel.create).toHaveBeenCalledWith({ ...NEW_CONTAINER, created_by: 3 }, 'trx');

    await request(app).put('/api/containers/5').set('Authorization', token(2)).send({ state: 'VIDE' });
    expect(await lastRecord()).toMatchObject({ spec: { action: 'container.update', resourceId: '5' }, details: { changes: { state: 'VIDE' } } });

    await request(app)
      .post('/api/containers/5/exit')
      .set('Authorization', token(2))
      .send({ vehicle_id: 7, destination_type: 'client', destination_name: 'CAMRAIL', reason: 'livraison', seal_number: 'P123', notes: 'RAS', processed: false });
    expect(await lastRecord()).toMatchObject({
      spec: { action: 'container.exit', resourceId: '5' },
      details: { container_number: 'TEST0000001', vehicle_id: 7, document_number: 'BS-2026-000012', destination_name: 'CAMRAIL', processed: false },
    });
    expect(containerExitService.exitContainer.mock.calls[0][0].id).toBe(2);

    await request(app).delete('/api/containers/5').set('Authorization', token(1));
    expect(await lastRecord()).toMatchObject({ spec: { action: 'container.delete', resourceId: '5' }, details: { container_number: 'TEST0000001' } });
    expect(containerModel.remove).toHaveBeenCalledWith('5', 'trx');
  });

  it('annulation du traitement : entrée container.unprocess avec le motif et le mouvement annulé', async () => {
    containerExitService.cancelLastExit.mockResolvedValue({ id: 5, container_number: 'TEST0000001', is_processed: false, cancelled_movement_id: 31 });

    await request(app).post('/api/containers/5/cancel-processing').set('Authorization', token(2)).send({ reason: 'Mauvais conteneur scanné' });

    expect(await lastRecord()).toMatchObject({
      actor: 2,
      spec: { action: 'container.unprocess', resource: 'containers', resourceId: '5' },
      details: { container_number: 'TEST0000001', reason: 'Mauvais conteneur scanné', movement_id: 31 },
    });
  });

  it('un refus métier (409) ne passe pas par le journal comme une réussite', async () => {
    audit.record.mockImplementationOnce(async () => {
      throw Object.assign(new Error('Ce conteneur est déjà marqué comme traité.'), { status: 409 });
    });

    const res = await request(app)
      .post('/api/containers/5/exit')
      .set('Authorization', token(2))
      .send({ vehicle_id: 7, destination_type: 'client', destination_name: 'CAMRAIL', reason: 'livraison', seal_number: 'P123', notes: 'RAS', processed: true });

    expect(res.status).toBe(409);
  });
});

describe('événements de sécurité', () => {
  let hash;
  beforeAll(async () => {
    hash = await bcrypt.hash('MotDePasse-Test-1', 4);
  });

  it('connexion réussie : auth.login, sans aucun secret', async () => {
    userModel.findByEmail.mockResolvedValue({ ...ACCOUNTS[2], password_hash: hash });

    await request(app).post('/api/auth/login').set('X-Forwarded-For', '10.0.0.8').send({ email: 'compte2@example.com', password: 'MotDePasse-Test-1' });

    const [entry] = audit.logSafely.mock.calls.at(-1);
    expect(entry).toMatchObject({ userId: 2, action: 'auth.login', resource: 'auth' });
    expect(JSON.stringify(entry)).not.toMatch(/MotDePasse|password|hash/i);
  });

  it('échecs de connexion : e-mail inconnu, mauvais mot de passe, compte désactivé', async () => {
    userModel.findByEmail.mockResolvedValueOnce(undefined);
    await request(app).post('/api/auth/login').send({ email: 'inconnu@example.com', password: 'x' });
    expect(audit.logSafely.mock.calls.at(-1)[0]).toMatchObject({ userId: null, action: 'auth.login_failed', details: { email: 'inconnu@example.com' } });

    userModel.findByEmail.mockResolvedValueOnce({ ...ACCOUNTS[2], password_hash: hash });
    await request(app).post('/api/auth/login').send({ email: 'compte2@example.com', password: 'faux' });
    expect(audit.logSafely.mock.calls.at(-1)[0]).toMatchObject({ userId: 2, action: 'auth.login_failed' });

    userModel.findByEmail.mockResolvedValueOnce({ ...ACCOUNTS[2], is_active: false, password_hash: hash });
    await request(app).post('/api/auth/login').send({ email: 'compte2@example.com', password: 'MotDePasse-Test-1' });
    expect(audit.logSafely.mock.calls.at(-1)[0]).toMatchObject({ userId: 2, action: 'auth.login_refused' });

    expect(JSON.stringify(audit.logSafely.mock.calls)).not.toMatch(/MotDePasse|"faux"/);
  });

  it('refus de permission : access.denied avec la permission et la route', async () => {
    await request(app).delete('/api/bookings/10').set('Authorization', token(3));

    expect(audit.logSafely.mock.calls.at(-1)[0]).toMatchObject({
      userId: 3,
      action: 'access.denied',
      resource: 'bookings',
      details: { permission: 'bookings:delete', method: 'DELETE', path: '/api/bookings/10' },
    });
    expect(bookingModel.remove).not.toHaveBeenCalled();
  });
});

describe('GET /audit-logs', () => {
  it('réservé à l\'admin, avec filtres validés', async () => {
    auditLogModel.findAll.mockResolvedValue({ data: [{ id: 1, action: 'user.update' }], pagination: { page: 1, limit: 50, total: 1, totalPages: 1 } });

    const admin = await request(app).get('/api/audit-logs?action=user.update&user_id=2&from=2026-10-01&to=2026-10-11').set('Authorization', token(1));
    const supervisor = await request(app).get('/api/audit-logs').set('Authorization', token(2));
    const invalid = await request(app).get('/api/audit-logs?from=hier').set('Authorization', token(1));

    expect([admin.status, supervisor.status, invalid.status]).toEqual([200, 403, 400]);
    expect(admin.body.data).toEqual({ logs: [{ id: 1, action: 'user.update' }], pagination: expect.any(Object) });
    expect(auditLogModel.findAll).toHaveBeenCalledWith({ action: 'user.update', user_id: 2, from: '2026-10-01', to: '2026-10-11', page: 1, limit: 50 });
  });

  it('refuse une date impossible (400), au lieu d\'une erreur PostgreSQL (500)', async () => {
    const res = await request(app).get('/api/audit-logs?to=2026-02-30').set('Authorization', token(1));

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('La date de fin doit être une date au format AAAA-MM-JJ.');
    expect(auditLogModel.findAll).not.toHaveBeenCalled();
  });
});
