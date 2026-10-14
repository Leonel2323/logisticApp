jest.mock('../../models/containerMovementModel', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
}));

const containerMovementModel = require('../../models/containerMovementModel');
const controller = require('../containerMovementController');

function mockRes() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
}

afterEach(() => {
  jest.clearAllMocks();
});

describe('containerMovementController', () => {
  it('exposes the read actions only', () => {
    expect(Object.keys(controller).sort()).toEqual(['getOne', 'list']);
  });

  it('list: returns the movements with their pagination', async () => {
    const pagination = { page: 1, limit: 10, total: 1, totalPages: 1 };
    containerMovementModel.findAll.mockResolvedValue({ data: [{ id: 1 }], pagination });
    const res = mockRes();

    await controller.list({ query: { page: 1, limit: 10 } }, res, jest.fn());

    expect(containerMovementModel.findAll).toHaveBeenCalledWith({ page: 1, limit: 10 });
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { movements: [{ id: 1 }], pagination } }));
  });

  it('getOne: returns the movement, or 404 in French', async () => {
    containerMovementModel.findById.mockResolvedValueOnce({ id: 7 });
    const found = mockRes();
    await controller.getOne({ params: { id: '7' } }, found, jest.fn());
    expect(found.json).toHaveBeenCalledWith(expect.objectContaining({ data: { id: 7 } }));

    containerMovementModel.findById.mockResolvedValueOnce(null);
    const missing = mockRes();
    await controller.getOne({ params: { id: '99' } }, missing, jest.fn());
    expect(missing.status).toHaveBeenCalledWith(404);
    expect(missing.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Mouvement introuvable.' }));
  });

  it('forwards unexpected errors to next', async () => {
    const err = new Error('connexion perdue');
    containerMovementModel.findAll.mockRejectedValue(err);
    const next = jest.fn();

    await controller.list({ query: {} }, mockRes(), next);

    expect(next).toHaveBeenCalledWith(err);
  });
});
