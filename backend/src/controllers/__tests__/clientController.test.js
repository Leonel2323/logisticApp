jest.mock('../../services/auditService', () => ({
  record: jest.fn(async (req, spec, work) => work('trx')),
}));
jest.mock('../../models/clientModel', () => ({
  findPaginated: jest.fn(),
  findDetail: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  findForAudit: jest.fn(),
}));

const audit = require('../../services/auditService');
const clientModel = require('../../models/clientModel');
const { list, detail, create, update, remove } = require('../clientController');

function mockRes() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    end: jest.fn().mockReturnThis(),
  };
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

const CLIENT = { id: 7, code: 'CLI0007', name: 'SOCAMAR', type: 'client' };

afterEach(() => {
  jest.clearAllMocks();
});

describe('list', () => {
  it('returns the clients page and its pagination', async () => {
    const pagination = { page: 1, limit: 20, total: 1, totalPages: 1 };
    clientModel.findPaginated.mockResolvedValue({ data: [CLIENT], pagination });
    const req = { query: { page: 1, limit: 20, type: 'client', search: 'SOCA' } };
    const res = mockRes();

    await list(req, res, jest.fn());

    expect(clientModel.findPaginated).toHaveBeenCalledWith(req.query);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { clients: [CLIENT], pagination }, error: null });
  });

  it('forwards database errors to next', async () => {
    const err = new Error('boom');
    clientModel.findPaginated.mockRejectedValue(err);
    const next = jest.fn();

    await list({ query: {} }, mockRes(), next);

    expect(next).toHaveBeenCalledWith(err);
  });
});

describe('detail', () => {
  it('returns the client with its bookings count', async () => {
    clientModel.findDetail.mockResolvedValue({ ...CLIENT, bookings_count: 3 });
    const res = mockRes();

    await detail({ params: { id: 7 } }, res, jest.fn());

    expect(clientModel.findDetail).toHaveBeenCalledWith(7);
    expect(res.json.mock.calls[0][0].data).toEqual({ ...CLIENT, bookings_count: 3 });
  });

  it('returns 404 in French when the client does not exist', async () => {
    clientModel.findDetail.mockResolvedValue(null);
    const res = mockRes();

    await detail({ params: { id: 999 } }, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ success: false, data: null, error: 'Client introuvable.' });
  });
});

describe('create', () => {
  it('creates the client inside an audited transaction and returns 201', async () => {
    clientModel.create.mockResolvedValue(CLIENT);
    const req = { body: { name: 'SOCAMAR', type: 'client' } };
    const res = mockRes();

    await create(req, res, jest.fn());

    expect(clientModel.create).toHaveBeenCalledWith(req.body, 'trx');
    const spec = audit.record.mock.calls[0][1];
    expect(spec).toMatchObject({ action: 'client.create', resource: 'clients' });
    expect(spec.details(CLIENT)).toEqual({ code: 'CLI0007', name: 'SOCAMAR' });
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it('forwards a 409 (duplicate name) to next', async () => {
    const err = httpError(409, 'Le nom de client "SOCAMAR" est déjà utilisé.');
    clientModel.create.mockRejectedValue(err);
    const next = jest.fn();
    const res = mockRes();

    await create({ body: { name: 'SOCAMAR' } }, res, next);

    expect(next).toHaveBeenCalledWith(err);
    expect(res.status).not.toHaveBeenCalled();
  });
});

describe('update', () => {
  it('updates the client and records the changes, with the before / after values and its author', async () => {
    const updated = { ...CLIENT, city: 'Douala' };
    clientModel.update.mockResolvedValue(updated);
    clientModel.findForAudit.mockResolvedValueOnce({ ...CLIENT, city: 'Kribi', created_by: 3 }).mockResolvedValueOnce({ ...updated, created_by: 3 });
    const req = { params: { id: 7 }, body: { city: 'Douala' } };
    const res = mockRes();

    await update(req, res, jest.fn());

    expect(clientModel.update).toHaveBeenCalledWith(7, { city: 'Douala' }, 'trx');
    expect(clientModel.findForAudit).toHaveBeenCalledWith(7, 'trx');
    const spec = audit.record.mock.calls[0][1];
    expect(spec).toMatchObject({ action: 'client.update', resourceId: 7 });
    expect(spec.details(updated)).toEqual({
      changes: { city: 'Douala' },
      label: CLIENT.name,
      created_by: 3,
      diff: { city: { from: 'Kribi', to: 'Douala' } },
    });
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('returns 404 when the client does not exist', async () => {
    clientModel.update.mockResolvedValue(undefined);
    const res = mockRes();

    await update({ params: { id: 999 }, body: { city: 'Douala' } }, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json.mock.calls[0][0].error).toBe('Client introuvable.');
  });

  it('forwards a 409 to next', async () => {
    const err = httpError(409, 'Le code client "CLI0004" est déjà utilisé.');
    clientModel.update.mockRejectedValue(err);
    const next = jest.fn();

    await update({ params: { id: 7 }, body: { code: 'CLI0004' } }, mockRes(), next);

    expect(next).toHaveBeenCalledWith(err);
  });
});

describe('remove', () => {
  it('deletes the client and returns 204', async () => {
    clientModel.remove.mockResolvedValue(CLIENT);
    const res = mockRes();

    await remove({ params: { id: 7 } }, res, jest.fn());

    expect(clientModel.remove).toHaveBeenCalledWith(7, 'trx');
    expect(audit.record.mock.calls[0][1]).toMatchObject({ action: 'client.delete', resourceId: 7 });
    expect(res.status).toHaveBeenCalledWith(204);
    expect(res.end).toHaveBeenCalled();
  });

  it('returns 404 when the client does not exist', async () => {
    clientModel.remove.mockResolvedValue(null);
    const res = mockRes();

    await remove({ params: { id: 999 } }, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('forwards the 409 raised when bookings are linked', async () => {
    const err = httpError(409, 'Impossible de supprimer le client "SOCAMAR" : 3 booking(s) associé(s).');
    clientModel.remove.mockRejectedValue(err);
    const next = jest.fn();

    await remove({ params: { id: 7 } }, mockRes(), next);

    expect(next).toHaveBeenCalledWith(err);
  });
});
