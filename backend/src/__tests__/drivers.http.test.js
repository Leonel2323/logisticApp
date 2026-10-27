// Chauffeurs (/api/drivers) de bout en bout : Express réel, JWT réel, validation Joi,
// permissions et journal d'audit. Le modèle est simulé : aucune connexion à la base.
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () => jest.fn(() => {
  throw new Error('Accès base inattendu dans un test HTTP');
}));
// Journal d'audit : l'action s'exécute avec une transaction factice « trx » ; la spec est gardée.
jest.mock('../services/auditService', () => ({
  record: jest.fn(async (req, spec, work) => work('trx')),
  logSafely: jest.fn(async () => {}),
  log: jest.fn(async () => {}),
}));
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({ findByEmail: jest.fn(), findById: jest.fn(), create: jest.fn() }));
jest.mock('../models/driverModel', () => ({
  findAll: jest.fn(),
  findPage: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  findForAudit: jest.fn(),
  assignVehicle: jest.fn(),
  unassignVehicle: jest.fn(),
  setOutOfService: jest.fn(),
  putBackInService: jest.fn(),
  getMissions: jest.fn(),
  getStats: jest.fn(),
  getExpiringPermits: jest.fn(),
  getExpiredPermits: jest.fn(),
}));

const request = require('supertest');
const app = require('../app');
const audit = require('../services/auditService');
const { generateToken } = require('../services/authService');
const userModel = require('../models/userModel');
const driverModel = require('../models/driverModel');
const { clearUserCache } = require('../services/currentUserService');

const token = (id) => `Bearer ${generateToken({ id, email: 'x@example.com', role: 'admin' })}`;
const asAdmin = token(1);
const asSupervisor = token(2);
const asOperator = token(3);
const asViewer = token(4);

const account = (id, role) => ({
  id,
  email: `${role}@example.com`,
  full_name: 'Test Exemple',
  role,
  is_active: true,
  can_import: false,
  must_change_password: false,
});
const ACCOUNTS = { 1: account(1, 'admin'), 2: account(2, 'supervisor'), 3: account(3, 'operator'), 4: account(4, 'viewer') };

const DRIVER = {
  id: 4,
  first_name: 'Jean',
  last_name: 'Mbarga',
  full_name: 'Jean Mbarga',
  phone: '+237699001122',
  permit_number: 'CM-PL-000001',
  permit_category: 'C',
  permit_expiry: '2027-06-30',
  status: 'actif',
};
const NEW_DRIVER = {
  first_name: 'Jean',
  last_name: 'Mbarga',
  permit_number: 'CM-PL-000001',
  permit_category: 'C',
  permit_expiry: '2027-06-30',
};
const pagination = { page: 1, limit: 10, total: 1, totalPages: 1 };
const businessError = (status, message) => Object.assign(new Error(message), { status });

/** Spec d'audit du dernier appel et détails calculés sur le résultat du modèle. */
function lastAudit(result) {
  const [, spec] = audit.record.mock.calls.at(-1);
  return { ...spec, details: spec.details ? spec.details(result) : undefined };
}

beforeEach(() => {
  jest.clearAllMocks();
  clearUserCache();
  userModel.findById.mockImplementation(async (id) => ACCOUNTS[id]);
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  console.error.mockRestore();
});

describe('GET /api/drivers', () => {
  it('keeps returning every driver as a plain array when no list parameter is sent (assignment selector)', async () => {
    driverModel.findAll.mockResolvedValue([{ ...DRIVER, vehicle_id: null, vehicle_plate: null }]);

    const res = await request(app).get('/api/drivers').set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([{ ...DRIVER, vehicle_id: null, vehicle_plate: null }]);
    expect(driverModel.findPage).not.toHaveBeenCalled();
  });

  it('lists a page of drivers with its pagination, query converted', async () => {
    driverModel.findPage.mockResolvedValue({ data: [DRIVER], pagination });

    const res = await request(app)
      .get('/api/drivers?page=2&limit=20&status=actif&permit_category=c&permit_status=expiring&has_vehicle=false&search=%20mbarga%20')
      .set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ drivers: [DRIVER], pagination });
    expect(driverModel.findPage).toHaveBeenCalledWith({
      page: 2,
      limit: 20,
      status: 'actif',
      permit_category: 'C',
      permit_status: 'expiring',
      has_vehicle: false,
      search: 'mbarga',
    });
  });

  it('paginates as soon as a filter is given', async () => {
    driverModel.findPage.mockResolvedValue({ data: [], pagination: { ...pagination, total: 0, totalPages: 0 } });

    await request(app).get('/api/drivers?status=inactif').set('Authorization', asViewer);

    expect(driverModel.findPage).toHaveBeenCalledWith({ status: 'inactif' });
    expect(driverModel.findAll).not.toHaveBeenCalled();
  });

  it('refuses invalid filters (400) without reaching the model', async () => {
    const res = await request(app).get('/api/drivers?permit_category=Z').set('Authorization', asViewer);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('La catégorie du permis doit être A, B, C, D ou E.');
    expect(driverModel.findPage).not.toHaveBeenCalled();
    expect(driverModel.findAll).not.toHaveBeenCalled();
  });

  it('requires authentication', async () => {
    expect((await request(app).get('/api/drivers')).status).toBe(401);
  });
});

describe('GET /api/drivers/stats', () => {
  it('returns the KPIs (route declared before /:id)', async () => {
    const stats = { total: 30, active: 27, inactive: 3, expired_permits: 2, expiring_permits: 4 };
    driverModel.getStats.mockResolvedValue(stats);

    const res = await request(app).get('/api/drivers/stats').set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(stats);
    expect(driverModel.findById).not.toHaveBeenCalled();
  });
});

describe('GET /api/drivers/expiring-permits', () => {
  it('lists the permits expiring within 30 days by default', async () => {
    driverModel.getExpiringPermits.mockResolvedValue([{ ...DRIVER, permit_status: 'expiring', permit_days_left: 16 }]);

    const res = await request(app).get('/api/drivers/expiring-permits').set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ drivers: [{ ...DRIVER, permit_status: 'expiring', permit_days_left: 16 }], count: 1, days: 30 });
    expect(driverModel.getExpiringPermits).toHaveBeenCalledWith(30);
    expect(driverModel.findById).not.toHaveBeenCalled();
  });

  it('accepts another delay and refuses an invalid one (400)', async () => {
    driverModel.getExpiringPermits.mockResolvedValue([]);

    const ok = await request(app).get('/api/drivers/expiring-permits?days=90').set('Authorization', asViewer);
    const bad = await request(app).get('/api/drivers/expiring-permits?days=0').set('Authorization', asViewer);

    expect(ok.body.data).toEqual({ drivers: [], count: 0, days: 90 });
    expect(driverModel.getExpiringPermits).toHaveBeenCalledWith(90);
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('Le délai doit être un nombre entier de jours compris entre 1 et 365.');
  });
});

describe('GET /api/drivers/expired-permits', () => {
  it('lists the expired permits', async () => {
    driverModel.getExpiredPermits.mockResolvedValue([{ ...DRIVER, permit_status: 'expired', permit_days_left: -43 }]);

    const res = await request(app).get('/api/drivers/expired-permits').set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(res.body.data.count).toBe(1);
    expect(res.body.data.drivers[0].permit_status).toBe('expired');
  });
});

describe('GET /api/drivers/:id', () => {
  it('returns the driver detail', async () => {
    driverModel.findById.mockResolvedValue({ ...DRIVER, vehicle: null, recent_missions: [] });

    const res = await request(app).get('/api/drivers/4').set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: 4, phone: '+237699001122', recent_missions: [] });
    expect(driverModel.findById).toHaveBeenCalledWith(4);
  });

  it('answers 404 in French for an unknown or deleted driver', async () => {
    driverModel.findById.mockResolvedValue(null);

    const res = await request(app).get('/api/drivers/99').set('Authorization', asViewer);

    expect([res.status, res.body.error]).toEqual([404, 'Chauffeur introuvable.']);
  });

  it('refuses an invalid id (400) without reaching the model', async () => {
    const res = await request(app).get('/api/drivers/abc').set('Authorization', asViewer);

    expect(res.status).toBe(400);
    expect(driverModel.findById).not.toHaveBeenCalled();
  });
});

describe('GET /api/drivers/:id/missions', () => {
  it('returns a page of missions', async () => {
    driverModel.getMissions.mockResolvedValue({ data: [{ id: 31 }], pagination });

    const res = await request(app).get('/api/drivers/4/missions?page=2').set('Authorization', asViewer);

    expect(res.body.data).toEqual({ missions: [{ id: 31 }], pagination });
    expect(driverModel.getMissions).toHaveBeenCalledWith(4, { page: 2, limit: 10 });
  });

  it('answers 404 for an unknown driver', async () => {
    driverModel.getMissions.mockResolvedValue(null);

    const res = await request(app).get('/api/drivers/99/missions').set('Authorization', asViewer);

    expect([res.status, res.body.error]).toEqual([404, 'Chauffeur introuvable.']);
  });
});

describe('POST /api/drivers', () => {
  it('creates the driver with the normalized payload, in the audited transaction', async () => {
    driverModel.create.mockResolvedValue({ ...DRIVER, permit_status: 'valid', permit_days_left: 259 });

    const res = await request(app)
      .post('/api/drivers')
      .set('Authorization', asSupervisor)
      .send({ ...NEW_DRIVER, first_name: ' Jean ', permit_number: 'cm-pl-000001', permit_category: 'c', phone: '699 00 11 22' });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ id: 4, permit_status: 'valid' });
    expect(driverModel.create).toHaveBeenCalledWith(
      { ...NEW_DRIVER, phone: '699 00 11 22', permit_number: 'CM-PL-000001', permit_category: 'C' },
      'trx'
    );
    expect(lastAudit(DRIVER)).toMatchObject({
      action: 'driver.create',
      resource: 'drivers',
      details: { full_name: 'Jean Mbarga', permit_number: 'CM-PL-000001', permit_category: 'C', status: 'actif' },
    });
  });

  it('refuses an invalid payload (400) with every message, without reaching the model', async () => {
    const res = await request(app).post('/api/drivers').set('Authorization', asAdmin).send({ first_name: 'J', permit_category: 'Z' });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Le prénom doit contenir au moins 2 caractères.');
    expect(res.body.error).toContain('Le nom est requis.');
    expect(res.body.error).toContain('La catégorie du permis doit être A, B, C, D ou E.');
    expect(driverModel.create).not.toHaveBeenCalled();
  });

  it('passes a duplicate permit refusal through (409)', async () => {
    driverModel.create.mockRejectedValue(businessError(409, 'Le numéro de permis « CM-PL-000001 » est déjà attribué à Paul Essomba.'));

    const res = await request(app).post('/api/drivers').set('Authorization', asAdmin).send(NEW_DRIVER);

    expect([res.status, res.body.error]).toEqual([409, 'Le numéro de permis « CM-PL-000001 » est déjà attribué à Paul Essomba.']);
  });

  it('is forbidden to the operator and the viewer (403)', async () => {
    expect((await request(app).post('/api/drivers').set('Authorization', asOperator).send(NEW_DRIVER)).status).toBe(403);
    expect((await request(app).post('/api/drivers').set('Authorization', asViewer).send(NEW_DRIVER)).status).toBe(403);
    expect(driverModel.create).not.toHaveBeenCalled();
  });
});

describe('PUT /api/drivers/:id', () => {
  it('updates only the sent fields and records them', async () => {
    driverModel.update.mockResolvedValue({ ...DRIVER, first_name: 'Paul', full_name: 'Paul Mbarga' });

    const res = await request(app).put('/api/drivers/4').set('Authorization', asSupervisor).send({ first_name: 'Paul' });

    expect(res.status).toBe(200);
    expect(driverModel.update).toHaveBeenCalledWith(4, { first_name: 'Paul' }, 'trx');
    expect(lastAudit({ full_name: 'Paul Mbarga' })).toMatchObject({
      action: 'driver.update',
      resourceId: 4,
      details: { full_name: 'Paul Mbarga', changes: { first_name: 'Paul' } },
    });
  });

  it('refuses an empty body (400)', async () => {
    const res = await request(app).put('/api/drivers/4').set('Authorization', asAdmin).send({});

    expect([res.status, res.body.error]).toEqual([400, 'Aucune modification à enregistrer.']);
    expect(driverModel.update).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown driver and passes the business refusals through', async () => {
    driverModel.update
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(businessError(409, 'Jean Mbarga conduit le véhicule TRSRLT0018 : retirez-le de ce véhicule avant de le passer en « inactif ».'));

    const missing = await request(app).put('/api/drivers/99').set('Authorization', asAdmin).send({ first_name: 'Paul' });
    const busy = await request(app).put('/api/drivers/4').set('Authorization', asAdmin).send({ status: 'inactif' });

    expect([missing.status, missing.body.error]).toEqual([404, 'Chauffeur introuvable.']);
    expect(busy.status).toBe(409);
  });
});

describe('DELETE /api/drivers/:id', () => {
  it('soft-deletes the driver (204) and records who was deleted', async () => {
    driverModel.remove.mockResolvedValue({ ...DRIVER, deleted_at: '2026-10-14T10:00:00.000Z' });

    const res = await request(app).delete('/api/drivers/4').set('Authorization', asAdmin);

    expect(res.status).toBe(204);
    expect(driverModel.remove).toHaveBeenCalledWith(4, 'trx');
    expect(lastAudit(DRIVER)).toMatchObject({
      action: 'driver.delete',
      resourceId: 4,
      details: { full_name: 'Jean Mbarga', permit_number: 'CM-PL-000001' },
    });
  });

  it('answers 404 for an unknown driver', async () => {
    driverModel.remove.mockResolvedValue(null);

    const res = await request(app).delete('/api/drivers/99').set('Authorization', asAdmin);

    expect([res.status, res.body.error]).toEqual([404, 'Chauffeur introuvable.']);
  });

  it('passes the business refusals through (409): vehicle assigned or movements', async () => {
    driverModel.remove.mockRejectedValue(businessError(409, "Impossible de supprimer Jean Mbarga : il conduit le véhicule TRSRLT0018. Retirez-le d'abord de ce véhicule."));

    const res = await request(app).delete('/api/drivers/4').set('Authorization', asAdmin);

    expect(res.status).toBe(409);
    expect(res.body.error).toContain('TRSRLT0018');
  });

  it('is reserved to the admin (403 for a supervisor)', async () => {
    const res = await request(app).delete('/api/drivers/4').set('Authorization', asSupervisor);

    expect(res.status).toBe(403);
    expect(driverModel.remove).not.toHaveBeenCalled();
  });
});

describe('POST /api/drivers/:id/assign-vehicle', () => {
  const assigned = {
    ...DRIVER,
    vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR', status: 'disponible' },
    previous_vehicle: null,
  };

  it('assigns the vehicle in the audited transaction: who, when, which vehicle', async () => {
    driverModel.assignVehicle.mockResolvedValue(assigned);

    const res = await request(app)
      .post('/api/drivers/4/assign-vehicle')
      .set('Authorization', asSupervisor)
      .send({ vehicle_id: '7', reason: ' Relève de nuit ' });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(assigned);
    expect(driverModel.assignVehicle).toHaveBeenCalledWith(4, 7, 'trx');
    expect(lastAudit(assigned)).toMatchObject({
      action: 'driver.assign_vehicle',
      resource: 'drivers',
      resourceId: 4,
      details: { full_name: 'Jean Mbarga', vehicle_id: 7, plate_number: 'TRSRLT0018', reason: 'Relève de nuit' },
    });
  });

  it('requires a vehicle (400)', async () => {
    const res = await request(app).post('/api/drivers/4/assign-vehicle').set('Authorization', asAdmin).send({});

    expect([res.status, res.body.error]).toEqual([400, 'Le véhicule est requis.']);
    expect(driverModel.assignVehicle).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown driver and passes the vehicle refusals through', async () => {
    driverModel.assignVehicle
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(businessError(404, "Le véhicule #7 n'existe pas."))
      .mockRejectedValueOnce(businessError(409, 'Le véhicule TRSRLT0018 est déjà conduit par Paul Essomba.'));

    const send = () => request(app).post('/api/drivers/4/assign-vehicle').set('Authorization', asAdmin).send({ vehicle_id: 7 });
    const [missing, unknownVehicle, busy] = [await send(), await send(), await send()];

    expect([missing.status, missing.body.error]).toEqual([404, 'Chauffeur introuvable.']);
    expect([unknownVehicle.status, unknownVehicle.body.error]).toEqual([404, "Le véhicule #7 n'existe pas."]);
    expect([busy.status, busy.body.error]).toEqual([409, 'Le véhicule TRSRLT0018 est déjà conduit par Paul Essomba.']);
  });

  it('is forbidden to the operator and the viewer (403)', async () => {
    const send = (as) => request(app).post('/api/drivers/4/assign-vehicle').set('Authorization', as).send({ vehicle_id: 7 });

    expect((await send(asOperator)).status).toBe(403);
    expect((await send(asViewer)).status).toBe(403);
    expect(driverModel.assignVehicle).not.toHaveBeenCalled();
  });
});

describe('POST /api/drivers/:id/unassign-vehicle', () => {
  const unassigned = { ...DRIVER, vehicle: null, previous_vehicle: { id: 7, plate_number: 'TRSRLT0018' } };

  it('removes the vehicle in the audited transaction and records which one was removed', async () => {
    driverModel.unassignVehicle.mockResolvedValue(unassigned);

    const res = await request(app).post('/api/drivers/4/unassign-vehicle').set('Authorization', asAdmin).send({ reason: 'Fin de contrat' });

    expect(res.status).toBe(200);
    expect(driverModel.unassignVehicle).toHaveBeenCalledWith(4, 'trx');
    expect(lastAudit(unassigned)).toMatchObject({
      action: 'driver.unassign_vehicle',
      resourceId: 4,
      details: { full_name: 'Jean Mbarga', vehicle_id: 7, plate_number: 'TRSRLT0018', reason: 'Fin de contrat' },
    });
  });

  it('works without a body', async () => {
    driverModel.unassignVehicle.mockResolvedValue(unassigned);

    const res = await request(app).post('/api/drivers/4/unassign-vehicle').set('Authorization', asSupervisor);

    expect(res.status).toBe(200);
    expect(lastAudit(unassigned).details.reason).toBeNull();
  });

  it('answers 404 for an unknown driver and 409 without a vehicle', async () => {
    driverModel.unassignVehicle
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(businessError(409, "Jean Mbarga n'a aucun véhicule affecté."));

    const missing = await request(app).post('/api/drivers/99/unassign-vehicle').set('Authorization', asAdmin);
    const none = await request(app).post('/api/drivers/4/unassign-vehicle').set('Authorization', asAdmin);

    expect([missing.status, missing.body.error]).toEqual([404, 'Chauffeur introuvable.']);
    expect([none.status, none.body.error]).toEqual([409, "Jean Mbarga n'a aucun véhicule affecté."]);
  });

  it('is forbidden to the operator (403)', async () => {
    expect((await request(app).post('/api/drivers/4/unassign-vehicle').set('Authorization', asOperator)).status).toBe(403);
  });
});

describe('GET /api/drivers?status_reason=', () => {
  it('filters the drivers out of service by reason, the expired permit included', async () => {
    driverModel.findPage.mockResolvedValue({ data: [], pagination: { ...pagination, total: 0, totalPages: 0 } });

    const res = await request(app).get('/api/drivers?status_reason=permis_expire').set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(driverModel.findPage).toHaveBeenCalledWith({ status_reason: 'permis_expire' });
  });
});

describe('POST /api/drivers/:id/deactivate', () => {
  const out = {
    ...DRIVER,
    status: 'inactif',
    status_reason: 'conge',
    status_note: 'Congé annuel',
    status_until: '2026-11-02',
    vehicle: null,
    previous_vehicle: { id: 7, plate_number: 'TRSRLT0018' },
    previous: { status: 'actif', status_reason: null },
  };

  it('puts the driver out of service in the audited transaction: reason, details, return, vehicle released, author', async () => {
    driverModel.setOutOfService.mockResolvedValue(out);

    const res = await request(app)
      .post('/api/drivers/4/deactivate')
      .set('Authorization', asSupervisor)
      .send({ reason: 'conge', note: ' Congé annuel ', until: '2026-11-02', release_vehicle: true });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(out);
    expect(driverModel.setOutOfService).toHaveBeenCalledWith(4, { reason: 'conge', note: 'Congé annuel', until: '2026-11-02', release_vehicle: true }, 2, 'trx');
    expect(lastAudit(out)).toMatchObject({
      action: 'driver.deactivate',
      resource: 'drivers',
      resourceId: 4,
      details: {
        full_name: 'Jean Mbarga',
        reason: 'conge',
        note: 'Congé annuel',
        until: '2026-11-02',
        previous_status: 'actif',
        previous_reason: null,
        released_vehicle_id: 7,
        released_plate_number: 'TRSRLT0018',
      },
    });
  });

  it('refuses a missing or automatic reason (400) without reaching the model', async () => {
    const send = (body) => request(app).post('/api/drivers/4/deactivate').set('Authorization', asAdmin).send(body);
    const [missing, automatic] = [await send({}), await send({ reason: 'permis_expire' })];

    expect([missing.status, missing.body.error]).toEqual([400, 'Le motif est obligatoire.']);
    expect(automatic.status).toBe(400);
    expect(driverModel.setOutOfService).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown driver and passes the refusals through (409)', async () => {
    driverModel.setOutOfService
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(businessError(409, 'Jean Mbarga conduit le véhicule TRSRLT0018 : retirez-le de ce véhicule pour le mettre hors service.'));
    const send = () => request(app).post('/api/drivers/4/deactivate').set('Authorization', asAdmin).send({ reason: 'suspension' });

    const [missing, busy] = [await send(), await send()];

    expect([missing.status, missing.body.error]).toEqual([404, 'Chauffeur introuvable.']);
    expect(busy.status).toBe(409);
  });

  it('is forbidden to the operator and the viewer (403)', async () => {
    const send = (as) => request(app).post('/api/drivers/4/deactivate').set('Authorization', as).send({ reason: 'conge' });

    expect((await send(asOperator)).status).toBe(403);
    expect((await send(asViewer)).status).toBe(403);
    expect(driverModel.setOutOfService).not.toHaveBeenCalled();
  });
});

describe('POST /api/drivers/:id/reactivate', () => {
  const back = { ...DRIVER, status: 'actif', status_reason: null, previous: { status: 'inactif', status_reason: 'accident' } };

  it('puts the driver back in service in the audited transaction, naming the former reason', async () => {
    driverModel.putBackInService.mockResolvedValue(back);

    const res = await request(app).post('/api/drivers/4/reactivate').set('Authorization', asAdmin);

    expect(res.status).toBe(200);
    expect(driverModel.putBackInService).toHaveBeenCalledWith(4, 1, 'trx');
    expect(lastAudit(back)).toMatchObject({
      action: 'driver.reactivate',
      resourceId: 4,
      details: { full_name: 'Jean Mbarga', previous_reason: 'accident' },
    });
  });

  it('answers 404 for an unknown driver and 409 when the permit must be renewed first', async () => {
    driverModel.putBackInService.mockResolvedValueOnce(null).mockRejectedValueOnce(businessError(409, 'Le permis de Jean Mbarga a expiré le 01/10/2026.'));

    const missing = await request(app).post('/api/drivers/99/reactivate').set('Authorization', asAdmin);
    const expired = await request(app).post('/api/drivers/4/reactivate').set('Authorization', asAdmin);

    expect(missing.status).toBe(404);
    expect([expired.status, expired.body.error]).toEqual([409, 'Le permis de Jean Mbarga a expiré le 01/10/2026.']);
  });

  it('is forbidden to the operator (403)', async () => {
    expect((await request(app).post('/api/drivers/4/reactivate').set('Authorization', asOperator)).status).toBe(403);
    expect(driverModel.putBackInService).not.toHaveBeenCalled();
  });
});
