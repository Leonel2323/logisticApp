jest.mock('../../services/auditService', () => ({
  record: jest.fn(async (req, spec, work) => work('trx')),
}));
jest.mock('../../models/containerModel', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  findForAudit: jest.fn(),
  markAsProcessed: jest.fn(),
  cancelProcessing: jest.fn(),
  getMovements: jest.fn(),
}));

const audit = require('../../services/auditService');
const containerModel = require('../../models/containerModel');
const {
  list,
  detail,
  create,
  update,
  remove,
  markProcessed,
  cancelProcessing,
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

describe('markProcessed', () => {
  it('marks the container as processed and returns it', async () => {
    const container = { id: 1, is_processed: true };
    containerModel.markAsProcessed.mockResolvedValue(container);

    const req = { user: ADMIN, params: { id: '1' }, body: {} };
    const res = mockRes();
    const next = jest.fn();

    await markProcessed(req, res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: container }));
  });

  it('returns 404 when the container does not exist', async () => {
    containerModel.markAsProcessed.mockResolvedValue(null);

    const req = { user: ADMIN, params: { id: '999' }, body: {} };
    const res = mockRes();
    const next = jest.fn();

    await markProcessed(req, res, next);

    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('forwards a conflict error (already processed) to next', async () => {
    const err = new Error('Ce conteneur est déjà marqué comme traité.');
    err.status = 409;
    containerModel.markAsProcessed.mockRejectedValue(err);

    const req = { user: ADMIN, params: { id: '1' }, body: {} };
    const res = mockRes();
    const next = jest.fn();

    await markProcessed(req, res, next);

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

describe('cancelProcessing', () => {
  it('cancels the processing with the reason and the connected user, then returns the container', async () => {
    const container = { id: 5, is_processed: false, cancelled_movement_id: 9 };
    containerModel.cancelProcessing.mockResolvedValue(container);

    const req = { user: ADMIN, params: { id: '5' }, body: { reason: 'Erreur de saisie' } };
    const res = mockRes();
    const next = jest.fn();

    await cancelProcessing(req, res, next);

    expect(containerModel.cancelProcessing).toHaveBeenCalledWith('5', { reason: 'Erreur de saisie', userId: 1 }, 'trx');
    const [, spec] = audit.record.mock.calls.at(-1);
    expect(spec.details({ ...container, container_number: 'MSCU1234567', created_by: 3 })).toEqual({
      container_number: 'MSCU1234567',
      reason: 'Erreur de saisie',
      movement_id: 9,
      label: 'MSCU1234567',
      created_by: 3,
    });
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: container }));
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 404 when the container does not exist', async () => {
    containerModel.cancelProcessing.mockResolvedValue(null);

    const res = mockRes();
    await cancelProcessing({ user: ADMIN, params: { id: '99' }, body: { reason: 'Erreur de saisie' } }, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('forwards a conflict error (not processed) to next', async () => {
    const err = Object.assign(new Error("Ce conteneur n'est pas marqué comme traité."), { status: 409 });
    containerModel.cancelProcessing.mockRejectedValue(err);

    const next = jest.fn();
    await cancelProcessing({ user: ADMIN, params: { id: '5' }, body: { reason: 'Erreur de saisie' } }, mockRes(), next);

    expect(next).toHaveBeenCalledWith(err);
  });
});
