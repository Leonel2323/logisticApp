// « Mes téléchargements » : droits du module, filtres de l'écran, plafonds, nom, conservation,
// mise à jour et journal d'audit. Modèles et rendu simulés (testés à part).
jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());
jest.mock('../../models/exportModel', () => ({
  purgeExpired: jest.fn(),
  countOwn: jest.fn(),
  create: jest.fn(),
  findOwn: jest.fn(),
  findOwnById: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  lookupNames: jest.fn(),
}));
jest.mock('../auditService', () => ({
  record: jest.fn(async (req, spec, work) => {
    const result = await work('trx');
    if (result) spec.details?.(result);
    return result;
  }),
  logSafely: jest.fn(async () => {}),
}));
jest.mock('../exportRenderService', () => ({
  ...jest.requireActual('../exportRenderService'),
  renderPdf: jest.fn(async () => Buffer.from('%PDF-1.3 export')),
  renderXlsx: jest.fn(async () => Buffer.from('PK xlsx')),
}));
jest.mock('../../models/bookingModel', () => ({ findAll: jest.fn(), getListStats: jest.fn() }));
jest.mock('../../models/fuelModel', () => ({ exportRows: jest.fn(), getStats: jest.fn() }));

const exportModel = require('../../models/exportModel');
const audit = require('../auditService');
const render = require('../exportRenderService');
const bookingModel = require('../../models/bookingModel');
const fuelModel = require('../../models/fuelModel');
const service = require('../exportService');

const NOW = new Date('2026-10-24T10:02:00.000Z');
const ADMIN = { id: 1, role: 'admin', is_active: true, full_name: 'Alice Admin', language: 'fr' };
const OPERATOR = { id: 3, role: 'operator', is_active: true, full_name: 'Omar Op', language: 'en' };
const NOBODY = { id: 9, role: 'inconnu', is_active: true, full_name: 'X' };
const req = (user) => ({ user, ip: '127.0.0.1' });

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: NOW });
  exportModel.countOwn.mockResolvedValue(3);
  exportModel.lookupNames.mockResolvedValue({ client_id: 'ALPHA', booking_id: null, vehicle_id: null, driver_id: null });
  exportModel.create.mockImplementation(async (data) => ({ id: 11, ...data, content: undefined }));
  bookingModel.findAll.mockResolvedValue({ data: [{ id: 1, booking_number: 'BK1', status: 'retard', days_past_end: 4 }], pagination: { total: 1 } });
  bookingModel.getListStats.mockResolvedValue({ total: 2, by_status: { en_attente: 0, en_cours: 1, retard: 1, cloture: 0 }, remaining_containers: 5 });
  fuelModel.exportRows.mockResolvedValue([]);
  fuelModel.getStats.mockResolvedValue({ count: 0, total_liters: 0, total_amount: 0, cost_per_liter_avg: null, anomalies_count: 2 });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('create', () => {
  it('generates the file with the screen filters, names it after the module and the date, keeps it 90 days', async () => {
    const created = await service.create(req(ADMIN), { module: 'bookings', format: 'pdf', filters: { status: 'retard', client_id: '4', page: 3, limit: 50, sneaky: 'x' } });

    // Mêmes filtres que la liste (pagination ignorée, inconnus retirés), une seule page au plafond.
    expect(bookingModel.findAll).toHaveBeenCalledWith({ status: 'retard', client_id: 4, page: 1, limit: 5000 });
    const input = render.renderPdf.mock.calls[0][0];
    expect(input.filters).toEqual(['Statut : En retard', 'Client : ALPHA']);
    expect(input.summary[0]).toEqual(['total', 2]);
    expect(input.generatedBy).toBe('Alice Admin');

    const stored = exportModel.create.mock.calls[0][0];
    expect(stored).toMatchObject({
      user_id: 1,
      module: 'bookings',
      format: 'pdf',
      name: 'Bookings - 24/10/2026 11:02',
      filters: { status: 'retard', client_id: 4 },
      language: 'fr',
      size_bytes: 15,
      row_count: 1,
    });
    expect(stored.expires_at.toISOString()).toBe('2027-01-22T10:02:00.000Z');
    expect(exportModel.purgeExpired).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'export.create', resource: 'user_exports' }), expect.any(Function));
    expect(created.available).toBe(true);
  });

  it('writes the name in the language of the account, and Excel on request', async () => {
    await service.create(req(OPERATOR), { module: 'bookings', format: 'xlsx', filters: {} });
    expect(render.renderXlsx).toHaveBeenCalled();
    expect(exportModel.create.mock.calls[0][0]).toMatchObject({ name: 'Bookings - 24 Oct 2026 11:02', language: 'en' });
  });

  it('refuses a module the account cannot read, before any reading', async () => {
    await expect(service.create(req(NOBODY), { module: 'bookings', format: 'pdf', filters: {} })).rejects.toMatchObject({ status: 403 });
    expect(bookingModel.findAll).not.toHaveBeenCalled();
  });

  it('refuses filters the screen would refuse', async () => {
    await expect(service.create(req(ADMIN), { module: 'bookings', format: 'pdf', filters: { status: 'perdu' } })).rejects.toMatchObject({ status: 400 });
    expect(exportModel.create).not.toHaveBeenCalled();
  });

  it('keeps suspicious fuel transactions to the managers, as the screen does', async () => {
    await expect(service.create(req(OPERATOR), { module: 'fuel', format: 'pdf', filters: { suspicious: true } })).rejects.toMatchObject({
      status: 403,
      message: 'Accès refusé : seuls un administrateur ou un superviseur voient les anomalies.',
    });
    // Sans ce filtre, l'opérateur exporte, sans colonne ni compteur d'anomalies.
    await service.create(req(OPERATOR), { module: 'fuel', format: 'pdf', filters: {} });
    const input = render.renderPdf.mock.calls[0][0];
    expect(input.columns.map((column) => column.key)).not.toContain('anomalies');
    expect(input.summary.map(([key]) => key)).not.toContain('anomalies_count');
  });

  it('caps the number of kept downloads and of rows', async () => {
    exportModel.countOwn.mockResolvedValue(50);
    await expect(service.create(req(ADMIN), { module: 'bookings', format: 'pdf', filters: {} })).rejects.toMatchObject({ status: 409 });

    exportModel.countOwn.mockResolvedValue(0);
    bookingModel.findAll.mockResolvedValue({ data: [], pagination: { total: 5001 } });
    await expect(service.create(req(ADMIN), { module: 'bookings', format: 'pdf', filters: {} })).rejects.toMatchObject({
      status: 400,
      message: "Trop d'enregistrements à exporter (5 001) : affinez les filtres pour en exporter 5 000 au plus.",
    });
  });
});

describe('list, download, refresh, rename, remove', () => {
  const ROW = { id: 11, module: 'bookings', format: 'pdf', name: 'Bookings - 20/10/2026 09:00', name_customized: false, filters: { status: 'retard' }, row_count: 1 };

  it('passes the filters, the sort and the facets through, as the model gives them', async () => {
    const facets = { by_module: { bookings: 2 }, by_format: { pdf: 2 }, expiring: 1 };
    exportModel.findOwn.mockResolvedValue({ data: [ROW], pagination: { total: 1 }, facets });
    const result = await service.list(ADMIN, { module: 'bookings', format: 'pdf', search: 'mois', expiring: true, sort: 'expiry', page: 2, limit: 20 });
    expect(exportModel.findOwn).toHaveBeenCalledWith(1, { module: 'bookings', format: 'pdf', search: 'mois', expiring: true, sort: 'expiry', page: 2, limit: 20 });
    expect(result.facets).toEqual(facets);
  });

  it('lists the downloads of the account and says which are still accessible', async () => {
    exportModel.findOwn.mockResolvedValue({ data: [ROW], pagination: { total: 1 } });
    const result = await service.list(ADMIN, { page: 1, limit: 10 });
    expect(exportModel.findOwn).toHaveBeenCalledWith(1, { page: 1, limit: 10 });
    expect(result.exports[0].available).toBe(true);
    expect((await service.list(NOBODY)).exports[0].available).toBe(false);
  });

  it('describes the saved filters in words, in the language of the account', async () => {
    exportModel.findOwn.mockResolvedValue({ data: [{ ...ROW, filters: { status: 'retard', client_id: 4 } }], pagination: { total: 1 } });
    expect((await service.list(ADMIN)).exports[0].filters_text).toEqual(['Statut : En retard', 'Client : ALPHA']);
    expect((await service.list(OPERATOR)).exports[0].filters_text).toEqual(['Status: Late', 'Client: ALPHA']);
    expect(exportModel.lookupNames).toHaveBeenCalledWith({ status: 'retard', client_id: 4 });
  });

  it('downloads under its name (characters forbidden in file names replaced) and traces it', async () => {
    exportModel.findOwnById.mockResolvedValue({ ...ROW, content: Buffer.from('%PDF') });
    const file = await service.download(req(ADMIN), 11);
    expect(file).toEqual({ fileName: 'Bookings - 20-10-2026 09-00.pdf', mimeType: 'application/pdf', content: Buffer.from('%PDF') });
    expect(exportModel.findOwnById).toHaveBeenCalledWith(11, 1, { withContent: true });
    expect(audit.logSafely).toHaveBeenCalledWith(expect.objectContaining({ action: 'export.download', resourceId: 11 }));
  });

  it('refuses the file of a module the account can no longer read; 404 for an unknown or expired one', async () => {
    exportModel.findOwnById.mockResolvedValue(ROW);
    await expect(service.download(req(NOBODY), 11)).rejects.toMatchObject({ status: 403 });
    exportModel.findOwnById.mockResolvedValue(null);
    expect(await service.download(req(ADMIN), 99)).toBeNull();
  });

  it('refresh regenerates with the same filters, renames after the new date and restarts the retention', async () => {
    exportModel.findOwnById.mockResolvedValue(ROW);
    exportModel.update.mockImplementation(async (id, userId, changes) => ({ ...ROW, ...changes }));

    const updated = await service.refresh(req(ADMIN), 11);

    expect(bookingModel.findAll).toHaveBeenCalledWith({ status: 'retard', page: 1, limit: 5000 });
    const [, userId, changes] = exportModel.update.mock.calls[0];
    expect(userId).toBe(1);
    expect(changes).toMatchObject({ name: 'Bookings - 24/10/2026 11:02', row_count: 1 });
    expect(changes.expires_at.toISOString()).toBe('2027-01-22T10:02:00.000Z');
    expect(updated.name).toBe('Bookings - 24/10/2026 11:02');
  });

  it('refresh keeps a name chosen by the user', async () => {
    exportModel.findOwnById.mockResolvedValue({ ...ROW, name: 'Retards du mois', name_customized: true });
    exportModel.update.mockImplementation(async (id, userId, changes) => ({ ...ROW, ...changes }));
    await service.refresh(req(ADMIN), 11);
    expect(exportModel.update.mock.calls[0][2]).not.toHaveProperty('name');
  });

  it('refresh says so when the saved filters are no longer valid', async () => {
    exportModel.findOwnById.mockResolvedValue({ ...ROW, filters: { status: 'ancien_statut' } });
    await expect(service.refresh(req(ADMIN), 11)).rejects.toMatchObject({ status: 409 });
  });

  it('rename marks the name as chosen; remove only touches the account export', async () => {
    exportModel.findOwnById.mockResolvedValue(ROW);
    exportModel.update.mockResolvedValue({ ...ROW, name: 'Retards', name_customized: true });
    await service.rename(ADMIN, 11, 'Retards');
    expect(exportModel.update).toHaveBeenCalledWith(11, 1, { name: 'Retards', name_customized: true });

    exportModel.remove.mockResolvedValue(ROW);
    await service.remove(req(ADMIN), 11);
    expect(exportModel.remove).toHaveBeenCalledWith(11, 1, 'trx');
    expect(audit.record).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ action: 'export.delete', resourceId: 11 }), expect.any(Function));
  });
});

describe('describeFilters', () => {
  it('writes every filter in words, in the language of the document', () => {
    const names = { client_id: null, booking_id: 'BK-9', vehicle_id: null, driver_id: null };
    expect(service.describeFilters('containers', { status: 'en_cours', movement: 'OUT', booking_id: 9, search: 'MSC' }, names, 'fr')).toEqual([
      'Statut : En cours',
      'Mouvement : Sortie (OUT)',
      'Booking : BK-9',
      'Recherche : « MSC »',
    ]);
    expect(service.describeFilters('vehicles', { has_driver: false }, {}, 'en')).toEqual(['With a driver: No']);
    expect(service.describeFilters('fuel', { date_from: '2026-10-01' }, {}, 'fr')).toEqual(['Du : 01/10/2026']);
  });
});
