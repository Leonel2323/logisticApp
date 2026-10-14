jest.mock('../../models/containerModel', () => ({
  create: jest.fn(),
  update: jest.fn(),
  lockById: jest.fn(),
}));

const containerModel = require('../../models/containerModel');
const containerService = require('../containerService');

const actor = (id, role) => ({ id, role, is_active: true, can_import: false });
const OPERATOR = actor(7, 'operator');
const SUPERVISOR = actor(2, 'supervisor');
const container = (extra = {}) => ({ id: 5, container_number: 'TEST0000001', created_by: 7, is_processed: false, ...extra });

afterEach(() => {
  jest.clearAllMocks();
});

describe('createContainer', () => {
  it('records who created the container (never taken from the payload)', async () => {
    containerModel.create.mockImplementation(async (data) => ({ id: 5, ...data }));

    await containerService.createContainer(OPERATOR, { container_number: 'TEST0000001', created_by: 99 }, 'trx');

    expect(containerModel.create).toHaveBeenCalledWith({ container_number: 'TEST0000001', created_by: 7 }, 'trx');
  });
});

describe('updateContainer : propriété de l\'operator', () => {
  it('lets an operator modify a container they created and that is not processed yet', async () => {
    containerModel.lockById.mockResolvedValue(container());
    containerModel.update.mockResolvedValue(container({ state: 'VIDE' }));

    await expect(containerService.updateContainer(OPERATOR, 5, { state: 'VIDE' }, 'trx')).resolves.toMatchObject({ state: 'VIDE' });
    // Ligne verrouillée : elle ne peut pas être traitée entre le contrôle et la mise à jour.
    expect(containerModel.lockById).toHaveBeenCalledWith(5, 'trx');
    expect(containerModel.update).toHaveBeenCalledWith(5, { state: 'VIDE' }, 'trx');
  });

  it.each([
    ['created by someone else', container({ created_by: 8 })],
    ['created before tracking (unknown author)', container({ created_by: null })],
    ['already processed', container({ is_processed: true })],
  ])('refuses (403) a container %s', async (label, existing) => {
    containerModel.lockById.mockResolvedValue(existing);

    await expect(containerService.updateContainer(OPERATOR, 5, { state: 'VIDE' }, 'trx')).rejects.toMatchObject({
      status: 403,
      message: 'Vous ne pouvez modifier que les conteneurs que vous avez créés et qui ne sont pas encore traités.',
    });
    expect(containerModel.update).not.toHaveBeenCalled();
  });

  it('returns null (404) for an unknown container', async () => {
    containerModel.lockById.mockResolvedValue(undefined);

    await expect(containerService.updateContainer(OPERATOR, 99, { state: 'VIDE' }, 'trx')).resolves.toBeNull();
  });

  it('lets admin and supervisor modify any container, without the ownership check', async () => {
    containerModel.update.mockResolvedValue(container({ state: 'VIDE' }));

    await containerService.updateContainer(SUPERVISOR, 5, { state: 'VIDE' }, 'trx');

    expect(containerModel.lockById).not.toHaveBeenCalled();
    expect(containerModel.update).toHaveBeenCalledWith(5, { state: 'VIDE' }, 'trx');
  });
});
