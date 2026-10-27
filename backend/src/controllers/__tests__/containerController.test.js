jest.mock('../../services/auditService', () => ({
  record: jest.fn(async (req, spec, work) => work('trx')),
  log: jest.fn(async () => {}),
}));
jest.mock('../../models/containerModel', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  findForAudit: jest.fn(),
  getMovements: jest.fn(),
  listExitDocuments: jest.fn(),
}));
jest.mock('../../services/containerExitService', () => ({
  exitContainer: jest.fn(),
  returnContainer: jest.fn(),
  markTreated: jest.fn(),
  cancelLastExit: jest.fn(),
}));

const audit = require('../../services/auditService');
const containerModel = require('../../models/containerModel');
const containerExitService = require('../../services/containerExitService');
const {
  list,
  detail,
  create,
  update,
  remove,
  exit,
  returnToYard,
  markTreated,
  cancelProcessing,
  cancelExit,
  exitDocumentsOf,
  movements,
} = require('../containerController');

// Utilisateur connecté (relu en base par authenticate dans l'application).
const ADMIN = { id: 1, role: 'admin', is_active: true, can_import: false };

function mockRes() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    end: jest.fn().mockReturnThis(),
  };
}

afterEach(() => {
  jest.clearAllMocks();
});

describe('list', () => {
  it('returns containers with pagination', async () => {
    containerModel.findAll.mockResolvedValue({
      data: [{ id: 1, container_number: 'MSCU00001' }],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });

    const req = { query: { type: '40FT' } };
    const res = mockRes();
    const next = jest.fn();

    await list(req, res, next);

    expect(containerModel.findAll).toHaveBeenCalledWith(req.query);
    const payload = res.json.mock.calls[0][0];
    expect(payload.data.containers).toHaveLength(1);
    expect(payload.data.pagination.total).toBe(1);
  });

  it('forwards unexpected errors to next', async () => {
    containerModel.findAll.mockRejectedValue(new Error('db down'));
    const req = { query: {} };
    const res = mockRes();
    const next = jest.fn();

    await list(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(Error));
  });
});

describe('detail', () => {
  it('returns the container with booking, client and movements', async () => {
    const container = { id: 1, container_number: 'MSCU00001', booking: {}, client: {}, movements: [] };
    containerModel.findById.mockResolvedValue(container);

    const req = { params: { id: '1' } };
    const res = mockRes();
    const next = jest.fn();

    await detail(req, res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: container }));
  });

  it('returns 404 when the container does not exist', async () => {
    containerModel.findById.mockResolvedValue(null);

    const req = { params: { id: '999' } };
    const res = mockRes();
    const next = jest.fn();

    await detail(req, res, next);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Conteneur introuvable.' }));
  });
});

describe('create', () => {
  it('creates a container and returns it with 201', async () => {
    const container = { id: 1, container_number: 'MSCU00001' };
    containerModel.create.mockResolvedValue(container);

    const req = { user: ADMIN, body: { container_number: 'MSCU00001', booking_id: 5 } };
    const res = mockRes();
    const next = jest.fn();

    await create(req, res, next);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: container }));
  });

  it('forwards a conflict error (duplicate container_number) to next', async () => {
    const err = new Error('Le numéro de conteneur "MSCU00001" est déjà utilisé.');
    err.status = 409;
    containerModel.create.mockRejectedValue(err);

    const req = { user: ADMIN, body: { container_number: 'MSCU00001', booking_id: 5 } };
    const res = mockRes();
    const next = jest.fn();

    await create(req, res, next);

    expect(next).toHaveBeenCalledWith(err);
  });

  it('forwards a not-found error (unknown booking_id) to next', async () => {
    const err = new Error("Le booking #999 n'existe pas.");
    err.status = 404;
    containerModel.create.mockRejectedValue(err);

    const req = { user: ADMIN, body: { container_number: 'MSCU00002', booking_id: 999 } };
    const res = mockRes();
    const next = jest.fn();

    await create(req, res, next);

    expect(next).toHaveBeenCalledWith(err);
  });
});

describe('update', () => {
  it('updates a container and returns it', async () => {
    const container = { id: 1, state: 'VIDE' };
    containerModel.update.mockResolvedValue(container);

    const req = { user: ADMIN, params: { id: '1' }, body: { state: 'VIDE' } };
    const res = mockRes();
    const next = jest.fn();

    await update(req, res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: container }));
  });

  it('records the before / after values and the author of the container (notification)', async () => {
    const updated = { id: 1, container_number: 'MSCU1234567', type: '40HC' };
    containerModel.update.mockResolvedValue(updated);
    containerModel.findForAudit
      .mockResolvedValueOnce({ id: 1, container_number: 'MSCU1234567', type: '20FT', created_by: 3, updated_at: new Date('2026-10-01T08:00:00Z') })
      .mockResolvedValueOnce({ id: 1, container_number: 'MSCU1234567', type: '40HC', created_by: 3, updated_at: new Date('2026-10-18T08:00:00Z') });

    await update({ user: ADMIN, params: { id: '1' }, body: { type: '40HC' } }, mockRes(), jest.fn());

    const [, spec] = audit.record.mock.calls.at(-1);
    expect(spec.details(updated)).toEqual({
      changes: { type: '40HC' },
      label: 'MSCU1234567',
      created_by: 3,
      diff: { type: { from: '20FT', to: '40HC' } },
    });
  });

  it('returns 404 when the container does not exist', async () => {
    containerModel.update.mockResolvedValue(null);

    const req = { user: ADMIN, params: { id: '999' }, body: { state: 'VIDE' } };
    const res = mockRes();
    const next = jest.fn();

    await update(req, res, next);

    expect(res.status).toHaveBeenCalledWith(404);
  });
});

describe('remove', () => {
  it('deletes a container and returns 204', async () => {
    containerModel.remove.mockResolvedValue({ id: 1 });

    const req = { params: { id: '1' } };
    const res = mockRes();
    const next = jest.fn();

    await remove(req, res, next);

    expect(res.status).toHaveBeenCalledWith(204);
    expect(res.end).toHaveBeenCalled();
  });

  it('records who created the deleted container (notification)', async () => {
    containerModel.remove.mockResolvedValue({ id: 1, container_number: 'MSCU1234567', created_by: 3 });

    await remove({ params: { id: '1' } }, mockRes(), jest.fn());

    const [, spec] = audit.record.mock.calls.at(-1);
    expect(spec.details({ id: 1, container_number: 'MSCU1234567', created_by: 3 })).toEqual({
      container_number: 'MSCU1234567',
      label: 'MSCU1234567',
      created_by: 3,
    });
  });

  it('returns 404 when the container does not exist', async () => {
    containerModel.remove.mockResolvedValue(null);

    const req = { params: { id: '999' } };
    const res = mockRes();
    const next = jest.fn();

    await remove(req, res, next);

    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('forwards a conflict error (existing movements) to next', async () => {
    const err = new Error('Impossible de supprimer un conteneur ayant des mouvements associés.');
    err.status = 409;
    containerModel.remove.mockRejectedValue(err);

    const req = { params: { id: '1' } };
    const res = mockRes();
    const next = jest.fn();

    await remove(req, res, next);

    expect(next).toHaveBeenCalledWith(err);
  });
});

describe('exit', () => {
  const body = { vehicle_id: 7, destination_type: 'client', destination_name: 'CAMRAIL', reason: 'livraison', processed: false };
  const container = { id: 1, container_number: 'MSCU1234567', movement_id: 31, status: 'en_cours' };
  const document = { id: 4, document_number: 'BS-2026-000012', destination_type: 'client', destination_name: 'CAMRAIL', reason: 'livraison', processed: false };

  it('records the exit with the connected user and answers 201 with the container and its document', async () => {
    containerExitService.exitContainer.mockResolvedValue({ container, document });

    const req = { user: ADMIN, params: { id: '1' }, body };
    const res = mockRes();
    await exit(req, res, jest.fn());

    expect(containerExitService.exitContainer).toHaveBeenCalledWith(ADMIN, '1', body, 'trx');
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { container, exit_document: document, driver_assignment: null } }));
  });

  it('journalises the exit with its document, destination and reason (never a token or a code)', async () => {
    containerExitService.exitContainer.mockResolvedValue({ container, document });

    await exit({ user: ADMIN, params: { id: '1' }, body }, mockRes(), jest.fn());

    const [, spec] = audit.record.mock.calls.at(-1);
    expect(spec).toMatchObject({ action: 'container.exit', resource: 'containers', resourceId: '1' });
    expect(spec.details({ container, document })).toEqual({
      container_number: 'MSCU1234567',
      label: 'MSCU1234567',
      movement_id: 31,
      document_number: 'BS-2026-000012',
      destination_type: 'client',
      destination_name: 'CAMRAIL',
      reason: 'livraison',
      processed: false,
      vehicle_id: 7,
      driver_id: null,
      driver_assigned: false,
    });
  });

  it('returns 404 when the container does not exist', async () => {
    containerExitService.exitContainer.mockResolvedValue(null);
    const res = mockRes();
    await exit({ user: ADMIN, params: { id: '999' }, body }, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('forwards a conflict (already out, vehicle in mission) to next', async () => {
    const err = Object.assign(new Error('Ce conteneur est déjà sorti.'), { status: 409 });
    containerExitService.exitContainer.mockRejectedValue(err);
    const next = jest.fn();
    await exit({ user: ADMIN, params: { id: '1' }, body }, mockRes(), next);
    expect(next).toHaveBeenCalledWith(err);
  });

  describe('lasting assignment of the driver', () => {
    const assignment = { vehicle_id: 7, plate_number: 'TRSRLT0018', driver_id: 12, driver_name: 'Paul Ngono' };
    const assigning = { ...body, driver_id: 12, assign_driver: true };

    it('is refused (403) to whoever cannot assign drivers, before anything is written', async () => {
      const res = mockRes();
      await exit({ user: { id: 3, role: 'operator', is_active: true }, params: { id: '1' }, body: assigning }, res, jest.fn());

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: "Vous n'avez pas le droit d'affecter un chauffeur à un véhicule." }));
      expect(containerExitService.exitContainer).not.toHaveBeenCalled();
    });

    it('lets an operator record an exit without assignment', async () => {
      containerExitService.exitContainer.mockResolvedValue({ container, document, assignment: null });
      const res = mockRes();
      await exit({ user: { id: 3, role: 'operator', is_active: true }, params: { id: '1' }, body: { ...body, assign_driver: false } }, res, jest.fn());
      expect(res.status).toHaveBeenCalledWith(201);
      expect(audit.log).not.toHaveBeenCalled();
    });

    it('journalises the assignment on the vehicle, in the transaction of the exit, and returns it', async () => {
      containerExitService.exitContainer.mockResolvedValue({ container, document, assignment });
      const res = mockRes();
      await exit({ user: ADMIN, params: { id: '1' }, body: assigning, ip: '10.0.0.1' }, res, jest.fn());

      expect(audit.log).toHaveBeenCalledWith(
        {
          userId: 1,
          action: 'vehicle.assign_driver',
          resource: 'vehicles',
          resourceId: 7,
          details: {
            plate_number: 'TRSRLT0018',
            driver_id: 12,
            driver_name: 'Paul Ngono',
            previous_driver_id: null,
            reason: 'Affecté lors de la sortie du conteneur MSCU1234567 (bon BS-2026-000012).',
          },
          ip: '10.0.0.1',
        },
        'trx'
      );
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { container, exit_document: document, driver_assignment: assignment } }));
      const [, spec] = audit.record.mock.calls.at(-1);
      expect(spec.details({ container, document, assignment })).toMatchObject({ driver_id: 12, driver_assigned: true });
    });
  });
});

describe('returnToYard', () => {
  it('records the return and journalises it', async () => {
    const container = { id: 1, container_number: 'MSCU1234567', movement_id: 33 };
    containerExitService.returnContainer.mockResolvedValue(container);

    const res = mockRes();
    await returnToYard({ user: ADMIN, params: { id: '1' }, body: { vehicle_id: 7 } }, res, jest.fn());

    expect(containerExitService.returnContainer).toHaveBeenCalledWith(ADMIN, '1', { vehicle_id: 7 }, 'trx');
    const [, spec] = audit.record.mock.calls.at(-1);
    expect(spec.action).toBe('container.return');
    expect(spec.details(container)).toEqual({ container_number: 'MSCU1234567', label: 'MSCU1234567', movement_id: 33 });
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: container }));
  });

  it('returns 404 for an unknown container', async () => {
    containerExitService.returnContainer.mockResolvedValue(null);
    const res = mockRes();
    await returnToYard({ user: ADMIN, params: { id: '9' }, body: {} }, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(404);
  });
});

describe('markTreated', () => {
  it('marks the container treated without a new movement', async () => {
    const container = { id: 1, container_number: 'MSCU1234567', status: 'traite' };
    containerExitService.markTreated.mockResolvedValue(container);

    const res = mockRes();
    await markTreated({ user: ADMIN, params: { id: '1' }, body: {} }, res, jest.fn());

    expect(containerExitService.markTreated).toHaveBeenCalledWith('1', 'trx');
    expect(audit.record.mock.calls.at(-1)[1].action).toBe('container.process');
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: container }));
  });

  it('returns 404 for an unknown container and forwards a conflict', async () => {
    containerExitService.markTreated.mockResolvedValueOnce(null);
    const res = mockRes();
    await markTreated({ user: ADMIN, params: { id: '9' }, body: {} }, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(404);

    const err = Object.assign(new Error('Ce conteneur est déjà marqué comme traité.'), { status: 409 });
    containerExitService.markTreated.mockRejectedValueOnce(err);
    const next = jest.fn();
    await markTreated({ user: ADMIN, params: { id: '1' }, body: {} }, mockRes(), next);
    expect(next).toHaveBeenCalledWith(err);
  });
});

describe('cancelProcessing', () => {
  it('cancels the processing (treated only) with the reason and the connected user', async () => {
    const container = { id: 5, is_processed: false, cancelled_movement_id: 9, cancelled_document_number: 'BS-2026-000012' };
    containerExitService.cancelLastExit.mockResolvedValue(container);

    const req = { user: ADMIN, params: { id: '5' }, body: { reason: 'Erreur de saisie' } };
    const res = mockRes();
    const next = jest.fn();

    await cancelProcessing(req, res, next);

    expect(containerExitService.cancelLastExit).toHaveBeenCalledWith(ADMIN, '5', { reason: 'Erreur de saisie', onlyTreated: true }, 'trx');
    const [, spec] = audit.record.mock.calls.at(-1);
    expect(spec.action).toBe('container.unprocess');
    expect(spec.details({ ...container, container_number: 'MSCU1234567', created_by: 3 })).toEqual({
      container_number: 'MSCU1234567',
      reason: 'Erreur de saisie',
      movement_id: 9,
      document_number: 'BS-2026-000012',
      label: 'MSCU1234567',
      created_by: 3,
    });
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: container }));
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 404 when the container does not exist', async () => {
    containerExitService.cancelLastExit.mockResolvedValue(null);

    const res = mockRes();
    await cancelProcessing({ user: ADMIN, params: { id: '99' }, body: { reason: 'Erreur de saisie' } }, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('forwards a conflict error (not processed) to next', async () => {
    const err = Object.assign(new Error("Ce conteneur n'est pas marqué comme traité."), { status: 409 });
    containerExitService.cancelLastExit.mockRejectedValue(err);

    const next = jest.fn();
    await cancelProcessing({ user: ADMIN, params: { id: '5' }, body: { reason: 'Erreur de saisie' } }, mockRes(), next);

    expect(next).toHaveBeenCalledWith(err);
  });
});

describe('cancelExit', () => {
  it('cancels the last exit of a container that is out, under its own audit action', async () => {
    const container = { id: 5, cancelled_movement_id: 9, cancelled_document_number: 'BS-2026-000012' };
    containerExitService.cancelLastExit.mockResolvedValue(container);

    await cancelExit({ user: ADMIN, params: { id: '5' }, body: { reason: 'Sortie saisie par erreur' } }, mockRes(), jest.fn());

    expect(containerExitService.cancelLastExit).toHaveBeenCalledWith(ADMIN, '5', { reason: 'Sortie saisie par erreur', onlyTreated: false }, 'trx');
    expect(audit.record.mock.calls.at(-1)[1].action).toBe('container.exit_cancel');
  });

  it('returns 404 for an unknown container', async () => {
    containerExitService.cancelLastExit.mockResolvedValue(null);
    const res = mockRes();
    await cancelExit({ user: ADMIN, params: { id: '99' }, body: { reason: 'abc' } }, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(404);
  });
});

describe('exitDocumentsOf', () => {
  it('lists the documents of a container', async () => {
    containerModel.listExitDocuments.mockResolvedValue([{ id: 4 }]);
    const res = mockRes();
    await exitDocumentsOf({ params: { id: '1' } }, res, jest.fn());
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: [{ id: 4 }] }));
  });

  it('returns 404 for an unknown container and forwards errors', async () => {
    containerModel.listExitDocuments.mockResolvedValueOnce(null);
    const res = mockRes();
    await exitDocumentsOf({ params: { id: '9' } }, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(404);

    const err = new Error('panne');
    containerModel.listExitDocuments.mockRejectedValueOnce(err);
    const next = jest.fn();
    await exitDocumentsOf({ params: { id: '1' } }, mockRes(), next);
    expect(next).toHaveBeenCalledWith(err);
  });
});

describe('movements', () => {
  it('returns the movement history of a container', async () => {
    const rows = [{ id: 1, movement_type: 'IN' }];
    containerModel.getMovements.mockResolvedValue(rows);

    const req = { params: { id: '1' } };
    const res = mockRes();
    const next = jest.fn();

    await movements(req, res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: rows }));
  });

  it('returns 404 when the container does not exist', async () => {
    containerModel.getMovements.mockResolvedValue(null);

    const req = { params: { id: '999' } };
    const res = mockRes();
    const next = jest.fn();

    await movements(req, res, next);

    expect(res.status).toHaveBeenCalledWith(404);
  });
});

