// Véhicules (/api/vehicles) de bout en bout : Express réel, JWT réel, validation Joi,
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
jest.mock('../models/vehicleModel', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  findForAudit: jest.fn(),
  assignDriver: jest.fn(),
  unassignDriver: jest.fn(),
  getMissions: jest.fn(),
  getStats: jest.fn(),
  endMission: jest.fn(),
  startMaintenance: jest.fn(),
  endMaintenance: jest.fn(),
  attachToTractor: jest.fn(),
}));

const request = require('supertest');
const app = require('../app');
const audit = require('../services/auditService');
const { generateToken } = require('../services/authService');
const userModel = require('../models/userModel');
const vehicleModel = require('../models/vehicleModel');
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

const VEHICLE = {
  id: 7,
  plate_number: 'TRSRLT0018',
  trailer_plate_number: 'SRCE0122',
  type: 'TRACTEUR_SEMI',
  status: 'disponible',
  driver_id: null,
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

describe('GET /api/vehicles', () => {
  it('lists a page of vehicles with its pagination, query converted', async () => {
    vehicleModel.findAll.mockResolvedValue({ data: [VEHICLE], pagination });

    const res = await request(app)
      .get('/api/vehicles?page=2&limit=20&has_driver=true&type=TRACTEUR_SEMI&search=%20lt-00%20')
      .set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ vehicles: [VEHICLE], pagination });
    expect(vehicleModel.findAll).toHaveBeenCalledWith({ page: 2, limit: 20, has_driver: true, type: 'TRACTEUR_SEMI', search: 'lt-00' });
  });

  it('applies 10 rows per page by default', async () => {
    vehicleModel.findAll.mockResolvedValue({ data: [], pagination: { ...pagination, total: 0, totalPages: 0 } });

    await request(app).get('/api/vehicles').set('Authorization', asViewer);

    expect(vehicleModel.findAll).toHaveBeenCalledWith({ page: 1, limit: 10 });
  });

  it('refuses invalid filters (400) without reaching the model', async () => {
    const res = await request(app).get('/api/vehicles?status=perdu').set('Authorization', asViewer);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Le statut doit être disponible, en_mission ou maintenance.');
    expect(vehicleModel.findAll).not.toHaveBeenCalled();
  });

  it('requires authentication', async () => {
    expect((await request(app).get('/api/vehicles')).status).toBe(401);
  });
});

describe('GET /api/vehicles/stats', () => {
  it('returns the KPIs (route declared before /:id)', async () => {
    const stats = { total: 37, available: 22, top_vehicles: [] };
    vehicleModel.getStats.mockResolvedValue(stats);

    const res = await request(app).get('/api/vehicles/stats').set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(stats);
    expect(vehicleModel.findById).not.toHaveBeenCalled();
  });
});

describe('GET /api/vehicles/:id', () => {
  it('returns the vehicle detail', async () => {
    vehicleModel.findById.mockResolvedValue({ ...VEHICLE, recent_missions: [] });

    const res = await request(app).get('/api/vehicles/7').set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ ...VEHICLE, recent_missions: [] });
    expect(vehicleModel.findById).toHaveBeenCalledWith(7);
  });

  it('answers 404 in French for an unknown or deleted vehicle', async () => {
    vehicleModel.findById.mockResolvedValue(null);

    const res = await request(app).get('/api/vehicles/99').set('Authorization', asViewer);

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Véhicule introuvable.');
  });

  it('refuses an invalid id (400) without reaching the model', async () => {
    const res = await request(app).get('/api/vehicles/abc').set('Authorization', asViewer);

    expect(res.status).toBe(400);
    expect(vehicleModel.findById).not.toHaveBeenCalled();
  });
});

describe('GET /api/vehicles/:id/missions', () => {
  it('returns a page of missions', async () => {
    vehicleModel.getMissions.mockResolvedValue({ data: [{ id: 40 }], pagination });

    const res = await request(app).get('/api/vehicles/7/missions?page=1&limit=5').set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ missions: [{ id: 40 }], pagination });
    expect(vehicleModel.getMissions).toHaveBeenCalledWith(7, { page: 1, limit: 5, order: 'desc' });
  });

  it('reads them in chronological order on request', async () => {
    vehicleModel.getMissions.mockResolvedValue({ data: [], pagination });

    await request(app).get('/api/vehicles/7/missions?order=asc').set('Authorization', asViewer);

    expect(vehicleModel.getMissions).toHaveBeenCalledWith(7, { page: 1, limit: 10, order: 'asc' });
  });

  it('answers 404 for an unknown vehicle', async () => {
    vehicleModel.getMissions.mockResolvedValue(null);

    const res = await request(app).get('/api/vehicles/99/missions').set('Authorization', asViewer);

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Véhicule introuvable.');
  });
});

describe('POST /api/vehicles', () => {
  it('creates the vehicle with the normalized payload, in the audited transaction', async () => {
    vehicleModel.create.mockResolvedValue(VEHICLE);

    const res = await request(app)
      .post('/api/vehicles')
      .set('Authorization', asSupervisor)
      .send({ plate_number: 'trsr lt-0018', trailer_plate_number: 'sr-ce 0122', type: 'TRACTEUR_SEMI', id: 99 });

    expect(res.status).toBe(201);
    expect(res.body.data).toEqual(VEHICLE);
    expect(vehicleModel.create).toHaveBeenCalledWith(
      { plate_number: 'TRSRLT0018', trailer_plate_number: 'SRCE0122', type: 'TRACTEUR_SEMI' },
      'trx'
    );
    expect(lastAudit(VEHICLE)).toMatchObject({
      action: 'vehicle.create',
      resource: 'vehicles',
      details: { plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'disponible', driver_id: null },
    });
  });

  it('refuses a status: it follows the missions and the maintenance (400)', async () => {
    const res = await request(app)
      .post('/api/vehicles')
      .set('Authorization', asAdmin)
      .send({ plate_number: 'TRSRLT0018', type: 'PORTEUR', status: 'en_mission' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Le statut ne se saisit pas : il change par les missions et la maintenance du véhicule.');
    expect(vehicleModel.create).not.toHaveBeenCalled();
  });

  it('no longer creates a lone trailer (former type)', async () => {
    const res = await request(app).post('/api/vehicles').set('Authorization', asAdmin).send({ plate_number: 'TRSRLT0018', type: 'REMORQUE' });

    expect(res.status).toBe(400);
    expect(vehicleModel.create).not.toHaveBeenCalled();
  });

  it('refuses an invalid payload (400) with every message', async () => {
    const res = await request(app).post('/api/vehicles').set('Authorization', asAdmin).send({ plate_number: 'x' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("L'immatriculation doit contenir au moins 4 lettres ou chiffres. Le type de véhicule est requis.");
    expect(vehicleModel.create).not.toHaveBeenCalled();
  });

  it('passes a duplicate plate refusal through (409)', async () => {
    vehicleModel.create.mockRejectedValue(businessError(409, "L'immatriculation « TRSRLT0018 » est déjà utilisée par un autre véhicule."));

    const res = await request(app).post('/api/vehicles').set('Authorization', asAdmin).send({ plate_number: 'TRSRLT0018', type: 'PORTEUR' });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("L'immatriculation « TRSRLT0018 » est déjà utilisée par un autre véhicule.");
  });

  it.each([['operator', asOperator], ['viewer', asViewer]])('is forbidden to the %s (403)', async (role, auth) => {
    const res = await request(app).post('/api/vehicles').set('Authorization', auth).send({ plate_number: 'TRSRLT0018', type: 'PORTEUR' });

    expect(res.status).toBe(403);
    expect(vehicleModel.create).not.toHaveBeenCalled();
  });
});

describe('PUT /api/vehicles/:id', () => {
  it('updates only the sent fields and records them', async () => {
    vehicleModel.update.mockResolvedValue({ ...VEHICLE, mileage: 260000 });

    const res = await request(app).put('/api/vehicles/7').set('Authorization', asSupervisor).send({ mileage: 260000 });

    expect(res.status).toBe(200);
    expect(vehicleModel.update).toHaveBeenCalledWith(7, { mileage: 260000 }, 'trx');
    expect(lastAudit({ ...VEHICLE, mileage: 260000 })).toMatchObject({
      action: 'vehicle.update',
      resource: 'vehicles',
      resourceId: 7,
      details: { plate_number: 'TRSRLT0018', changes: { mileage: 260000 } },
    });
  });

  it('refuses an empty body (400)', async () => {
    const res = await request(app).put('/api/vehicles/7').set('Authorization', asAdmin).send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Aucune modification à enregistrer.');
  });

  it('answers 404 for an unknown vehicle', async () => {
    vehicleModel.update.mockResolvedValue(null);

    const res = await request(app).put('/api/vehicles/99').set('Authorization', asAdmin).send({ mileage: 1000 });

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Véhicule introuvable.');
  });
});

describe('DELETE /api/vehicles/:id', () => {
  it('soft-deletes the vehicle (204) and records the freed driver', async () => {
    const deleted = { ...VEHICLE, deleted_at: '2026-10-14T10:00:00.000Z', previous_driver_id: 12 };
    vehicleModel.remove.mockResolvedValue(deleted);

    const res = await request(app).delete('/api/vehicles/7').set('Authorization', asAdmin);

    expect(res.status).toBe(204);
    expect(vehicleModel.remove).toHaveBeenCalledWith(7, 'trx');
    expect(lastAudit(deleted)).toMatchObject({
      action: 'vehicle.delete',
      resourceId: 7,
      details: { plate_number: 'TRSRLT0018', previous_driver_id: 12 },
    });
  });

  it('answers 404 for an unknown vehicle', async () => {
    vehicleModel.remove.mockResolvedValue(null);

    const res = await request(app).delete('/api/vehicles/99').set('Authorization', asAdmin);

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Véhicule introuvable.');
  });

  it('passes the business refusal through (409)', async () => {
    vehicleModel.remove.mockRejectedValue(businessError(409, 'Ce véhicule est en mission.'));

    const res = await request(app).delete('/api/vehicles/7').set('Authorization', asAdmin);

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Ce véhicule est en mission.');
  });

  it('is reserved to the admin (403 for a supervisor)', async () => {
    expect((await request(app).delete('/api/vehicles/7').set('Authorization', asSupervisor)).status).toBe(403);
    expect(vehicleModel.remove).not.toHaveBeenCalled();
  });
});

describe('POST /api/vehicles/:id/assign-driver', () => {
  const assigned = {
    ...VEHICLE,
    driver_id: 12,
    previous_driver_id: 4,
    driver: { id: 12, first_name: 'Jean', last_name: 'Mbarga', full_name: 'Jean Mbarga', phone: '+237699001122' },
  };

  it('assigns the driver in the audited transaction: who, when, which driver, which one before', async () => {
    vehicleModel.assignDriver.mockResolvedValue(assigned);

    const res = await request(app)
      .post('/api/vehicles/7/assign-driver')
      .set('Authorization', asSupervisor)
      .send({ driver_id: '12', reason: ' Relève de nuit ' });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(assigned);
    expect(vehicleModel.assignDriver).toHaveBeenCalledWith(7, 12, 'trx');
    expect(lastAudit(assigned)).toMatchObject({
      action: 'vehicle.assign_driver',
      resource: 'vehicles',
      resourceId: 7,
      details: {
        plate_number: 'TRSRLT0018',
        driver_id: 12,
        driver_name: 'Jean Mbarga',
        previous_driver_id: 4,
        reason: 'Relève de nuit',
      },
    });
  });

  it('requires a driver (400)', async () => {
    const res = await request(app).post('/api/vehicles/7/assign-driver').set('Authorization', asAdmin).send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Le chauffeur est requis.');
    expect(vehicleModel.assignDriver).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown vehicle and passes the driver refusals through', async () => {
    vehicleModel.assignDriver
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(businessError(404, "Le chauffeur #12 n'existe pas."))
      .mockRejectedValueOnce(businessError(409, 'Jean Mbarga conduit déjà le véhicule CMSRLT0001.'));

    const send = () => request(app).post('/api/vehicles/7/assign-driver').set('Authorization', asAdmin).send({ driver_id: 12 });
    const [missing, unknownDriver, busy] = [await send(), await send(), await send()];

    expect([missing.status, missing.body.error]).toEqual([404, 'Véhicule introuvable.']);
    expect([unknownDriver.status, unknownDriver.body.error]).toEqual([404, "Le chauffeur #12 n'existe pas."]);
    expect([busy.status, busy.body.error]).toEqual([409, 'Jean Mbarga conduit déjà le véhicule CMSRLT0001.']);
  });

  it('is forbidden to the operator (403)', async () => {
    const res = await request(app).post('/api/vehicles/7/assign-driver').set('Authorization', asOperator).send({ driver_id: 12 });

    expect(res.status).toBe(403);
  });
});

describe('POST /api/vehicles/:id/unassign-driver', () => {
  const unassigned = {
    ...VEHICLE,
    previous_driver_id: 12,
    previous_driver: { id: 12, first_name: 'Jean', last_name: 'Mbarga', full_name: 'Jean Mbarga', phone: '+237699001122' },
  };

  it('removes the driver in the audited transaction and records who was removed', async () => {
    vehicleModel.unassignDriver.mockResolvedValue(unassigned);

    const res = await request(app).post('/api/vehicles/7/unassign-driver').set('Authorization', asAdmin).send({});

    expect(res.status).toBe(200);
    expect(vehicleModel.unassignDriver).toHaveBeenCalledWith(7, 'trx');
    expect(lastAudit(unassigned)).toMatchObject({
      action: 'vehicle.unassign_driver',
      resourceId: 7,
      details: { plate_number: 'TRSRLT0018', previous_driver_id: 12, previous_driver_name: 'Jean Mbarga' },
    });
  });

  it('answers 404 for an unknown vehicle and 409 without a driver', async () => {
    vehicleModel.unassignDriver
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(businessError(409, "Aucun chauffeur n'est affecté à ce véhicule."));

    const missing = await request(app).post('/api/vehicles/99/unassign-driver').set('Authorization', asAdmin);
    const none = await request(app).post('/api/vehicles/7/unassign-driver').set('Authorization', asAdmin);

    expect([missing.status, missing.body.error]).toEqual([404, 'Véhicule introuvable.']);
    expect([none.status, none.body.error]).toEqual([409, "Aucun chauffeur n'est affecté à ce véhicule."]);
  });
});

describe('POST /api/vehicles/:id/end-mission', () => {
  const ended = { vehicle: { ...VEHICLE, status: 'disponible' }, mission: { id: 40, status: 'terminee' } };

  it.each([['operator', asOperator, 3], ['supervisor', asSupervisor, 2]])(
    'ends the mission for the %s, in the audited transaction',
    async (role, auth, userId) => {
      vehicleModel.endMission.mockResolvedValue(ended);

      const res = await request(app)
        .post('/api/vehicles/7/end-mission')
        .set('Authorization', auth)
        .send({ mission_id: '40', reason: ' Retour au parc ' });

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual(ended);
      expect(vehicleModel.endMission).toHaveBeenCalledWith(7, { missionId: 40, userId }, 'trx');
      expect(lastAudit(ended)).toMatchObject({
        action: 'vehicle.end_mission',
        resource: 'vehicles',
        resourceId: 7,
        details: { plate_number: 'TRSRLT0018', mission_id: 40, status: 'disponible', reason: 'Retour au parc' },
      });
    }
  );

  it('answers 404 for an unknown vehicle and passes the refusal through (409)', async () => {
    vehicleModel.endMission
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(businessError(409, "Ce véhicule n'est pas en mission."));

    const send = () => request(app).post('/api/vehicles/7/end-mission').set('Authorization', asAdmin).send({});
    const [missing, idle] = [await send(), await send()];

    expect([missing.status, missing.body.error]).toEqual([404, 'Véhicule introuvable.']);
    expect([idle.status, idle.body.error]).toEqual([409, "Ce véhicule n'est pas en mission."]);
  });

  it('is forbidden to the viewer (403)', async () => {
    expect((await request(app).post('/api/vehicles/7/end-mission').set('Authorization', asViewer).send({})).status).toBe(403);
    expect(vehicleModel.endMission).not.toHaveBeenCalled();
  });
});

describe('POST /api/vehicles/:id/maintenance and /end-maintenance', () => {
  it('starts then ends a maintenance, each audited with its note', async () => {
    vehicleModel.startMaintenance.mockResolvedValue({ ...VEHICLE, status: 'maintenance' });
    vehicleModel.endMaintenance.mockResolvedValue({ ...VEHICLE, status: 'disponible' });

    const start = await request(app).post('/api/vehicles/7/maintenance').set('Authorization', asSupervisor).send({ reason: 'Vidange' });
    expect(start.status).toBe(200);
    expect(vehicleModel.startMaintenance).toHaveBeenCalledWith(7, 'trx');
    expect(lastAudit({ ...VEHICLE, status: 'maintenance' })).toMatchObject({
      action: 'vehicle.maintenance_start',
      details: { plate_number: 'TRSRLT0018', status: 'maintenance', reason: 'Vidange' },
    });

    const end = await request(app).post('/api/vehicles/7/end-maintenance').set('Authorization', asSupervisor).send({});
    expect(end.status).toBe(200);
    expect(vehicleModel.endMaintenance).toHaveBeenCalledWith(7, 'trx');
    expect(lastAudit({ ...VEHICLE, status: 'disponible' })).toMatchObject({
      action: 'vehicle.maintenance_end',
      details: { plate_number: 'TRSRLT0018', status: 'disponible', reason: null },
    });
  });

  it('passes the refusal through (409)', async () => {
    vehicleModel.startMaintenance.mockRejectedValue(businessError(409, 'Ce véhicule est déjà en maintenance.'));

    const res = await request(app).post('/api/vehicles/7/maintenance').set('Authorization', asAdmin).send({});

    expect([res.status, res.body.error]).toEqual([409, 'Ce véhicule est déjà en maintenance.']);
  });

  it('is forbidden to the operator (403)', async () => {
    expect((await request(app).post('/api/vehicles/7/maintenance').set('Authorization', asOperator).send({})).status).toBe(403);
    expect((await request(app).post('/api/vehicles/7/end-maintenance').set('Authorization', asOperator).send({})).status).toBe(403);
    expect(vehicleModel.startMaintenance).not.toHaveBeenCalled();
    expect(vehicleModel.endMaintenance).not.toHaveBeenCalled();
  });
});

describe('POST /api/vehicles/:id/attach-to-tractor', () => {
  const attached = {
    tractor: { id: 4, plate_number: 'TRSRLT0004', trailer_plate_number: 'SRCE0007' },
    trailer: { id: 7, plate_number: 'SRCE0007' },
    previous_driver_id: 12,
  };

  it('attaches the former trailer to its tractor and records the archived trailer', async () => {
    vehicleModel.attachToTractor.mockResolvedValue(attached);

    const res = await request(app).post('/api/vehicles/7/attach-to-tractor').set('Authorization', asAdmin).send({ tractor_id: '4' });

    expect(res.status).toBe(200);
    expect(vehicleModel.attachToTractor).toHaveBeenCalledWith(7, 4, 'trx');
    expect(lastAudit(attached)).toMatchObject({
      action: 'vehicle.attach_trailer',
      resourceId: 7,
      details: { trailer_plate_number: 'SRCE0007', tractor_id: 4, tractor_plate_number: 'TRSRLT0004', previous_driver_id: 12 },
    });
  });

  it('requires the tractor (400) without reaching the model', async () => {
    const res = await request(app).post('/api/vehicles/7/attach-to-tractor').set('Authorization', asAdmin).send({});

    expect([res.status, res.body.error]).toEqual([400, 'Le tracteur est requis.']);
    expect(vehicleModel.attachToTractor).not.toHaveBeenCalled();
  });

  it('is forbidden to the operator (403)', async () => {
    const res = await request(app).post('/api/vehicles/7/attach-to-tractor').set('Authorization', asOperator).send({ tractor_id: 4 });

    expect(res.status).toBe(403);
  });
});
