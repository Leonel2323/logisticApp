jest.mock('../../models/draftModel', () => ({
  listForUser: jest.fn(),
  findOwned: jest.fn(),
  countFor: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
}));

const draftModel = require('../../models/draftModel');
const draftService = require('../draftService');

const user = (role, id = 4) => ({ id, role, is_active: true, can_import: false });
const ADMIN = user('admin');
const OPERATOR = user('operator');
const VIEWER = user('viewer');

beforeEach(() => jest.clearAllMocks());

describe('formulaires autorisés', () => {
  it('follows the create permissions of the matrix', () => {
    expect(draftService.allowedResources(ADMIN)).toEqual(['bookings', 'containers', 'clients', 'vehicles', 'drivers', 'fuel', 'billing_files']);
    expect(draftService.allowedResources(OPERATOR)).toEqual(['containers', 'fuel', 'billing_files']);
    expect(draftService.allowedResources(VIEWER)).toEqual([]);
  });
});

describe('list', () => {
  it('lists the account drafts of the forms it may use', async () => {
    draftModel.listForUser.mockResolvedValue([]);
    await draftService.list(OPERATOR);
    expect(draftModel.listForUser).toHaveBeenCalledWith(4, ['containers', 'fuel', 'billing_files']);
  });

  it('refuses (403) a form the account cannot use', async () => {
    await expect(draftService.list(OPERATOR, { resource: 'bookings' })).rejects.toMatchObject({ status: 403 });
    expect(draftModel.listForUser).not.toHaveBeenCalled();
  });
});

describe('get / update / remove : propriétaire seulement', () => {
  it('answers 404 for a draft that is not the account own (never reveals it)', async () => {
    draftModel.findOwned.mockResolvedValue(undefined);

    await expect(draftService.get(ADMIN, 12)).rejects.toMatchObject({ status: 404, message: 'Brouillon introuvable.' });
    await expect(draftService.update(ADMIN, 12, { data: {} })).rejects.toMatchObject({ status: 404 });
    expect(draftModel.findOwned).toHaveBeenCalledWith(12, 4);
    expect(draftModel.update).not.toHaveBeenCalled();
  });

  it('returns its own draft with its content', async () => {
    const draft = { id: 12, resource: 'bookings', data: { booking_number: 'ZU1' } };
    draftModel.findOwned.mockResolvedValue(draft);
    await expect(draftService.get(ADMIN, 12)).resolves.toBe(draft);
  });

  it('refuses a draft of a form the account can no longer use (role changed)', async () => {
    draftModel.findOwned.mockResolvedValue({ id: 12, resource: 'bookings' });
    await expect(draftService.get(OPERATOR, 12)).rejects.toMatchObject({ status: 403 });
  });

  it('updates its own draft', async () => {
    draftModel.findOwned.mockResolvedValue({ id: 12, resource: 'containers' });
    draftModel.update.mockResolvedValue({ id: 12 });

    await draftService.update(OPERATOR, 12, { data: { container_number: 'MSKU1' } });

    expect(draftModel.update).toHaveBeenCalledWith(12, 4, { data: { container_number: 'MSKU1' } });
  });

  it('removes only its own draft, even without the create permission any more', async () => {
    draftModel.remove.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await expect(draftService.remove(VIEWER, 12)).resolves.toBeUndefined();
    await expect(draftService.remove(VIEWER, 13)).rejects.toMatchObject({ status: 404 });
    expect(draftModel.remove).toHaveBeenCalledWith(12, 4);
  });
});

describe('create', () => {
  const DRAFT = { resource: 'bookings', label: 'ZU1', data: { booking_number: 'ZU1' } };

  it('keeps the draft for its author', async () => {
    draftModel.countFor.mockResolvedValue(0);
    draftModel.create.mockResolvedValue({ id: 1 });

    await draftService.create(ADMIN, DRAFT);

    expect(draftModel.create).toHaveBeenCalledWith({ userId: 4, ...DRAFT });
  });

  it('refuses (403) a form the account cannot use', async () => {
    await expect(draftService.create(OPERATOR, DRAFT)).rejects.toMatchObject({ status: 403 });
    expect(draftModel.create).not.toHaveBeenCalled();
  });

  it('refuses (409) beyond 20 drafts for one form, with a way out', async () => {
    draftModel.countFor.mockResolvedValue(20);

    await expect(draftService.create(ADMIN, DRAFT)).rejects.toMatchObject({
      status: 409,
      message: "Vous avez déjà 20 brouillons pour ce formulaire : terminez-en ou supprimez-en un avant d'en garder un autre.",
    });
    expect(draftModel.create).not.toHaveBeenCalled();
  });
});
