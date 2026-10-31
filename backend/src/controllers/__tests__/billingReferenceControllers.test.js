jest.mock('../../services/auditService', () => ({
  record: jest.fn(async (req, spec, work) => work('trx')),
}));
jest.mock('../../models/thirdPartyModel', () => ({
  findPaginated: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
}));
jest.mock('../../models/billingItemModel', () => ({
  findPaginated: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
}));
jest.mock('../../services/settingsService', () => ({
  overview: jest.fn(),
  history: jest.fn(),
  addVersion: jest.fn(),
}));

const audit = require('../../services/auditService');
const thirdPartyModel = require('../../models/thirdPartyModel');
const billingItemModel = require('../../models/billingItemModel');
const settingsService = require('../../services/settingsService');
const thirdParties = require('../thirdPartyController');
const billingItems = require('../billingItemController');
const settings = require('../settingController');

function mockRes() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    end: jest.fn().mockReturnThis(),
  };
}

const USER = { id: 1, role: 'admin' };
const body = (res) => res.json.mock.calls[0][0];

afterEach(() => jest.clearAllMocks());

describe('thirdPartyController', () => {
  it('lists third parties with their pagination', async () => {
    const pagination = { page: 1, limit: 10, total: 1, totalPages: 1 };
    thirdPartyModel.findPaginated.mockResolvedValue({ data: [{ id: 1, code: 'PAD' }], pagination });
    const res = mockRes();
    await thirdParties.list({ query: { page: 1 } }, res, jest.fn());
    expect(body(res)).toEqual({ success: true, data: { third_parties: [{ id: 1, code: 'PAD' }], pagination }, error: null });
  });

  it('answers 404 in French for an unknown third party', async () => {
    thirdPartyModel.findById.mockResolvedValue(undefined);
    const res = mockRes();
    await thirdParties.detail({ params: { id: 9 }, headers: {} }, res, jest.fn());
    expect(res.status).toHaveBeenCalledWith(404);
    expect(body(res).error).toBe('Tiers introuvable.');
  });

  it('creates inside the audited transaction, as the connected user', async () => {
    thirdPartyModel.create.mockResolvedValue({ id: 2, code: 'TIE0001', name: 'Transports Ndong' });
    const req = { body: { name: 'Transports Ndong', kind: 'transporteur' }, user: USER };
    const res = mockRes();
    await thirdParties.create(req, res, jest.fn());
    expect(thirdPartyModel.create).toHaveBeenCalledWith(req.body, USER, 'trx');
    expect(audit.record.mock.calls[0][1]).toMatchObject({ action: 'third_party.create', resource: 'third_parties' });
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it('passes business errors (409) to the error handler', async () => {
    const err = Object.assign(new Error('Le tiers « PAD » existe déjà.'), { status: 409 });
    thirdPartyModel.update.mockRejectedValue(err);
    const next = jest.fn();
    await thirdParties.update({ params: { id: 1 }, body: { name: 'PAD' }, user: USER }, mockRes(), next);
    expect(next).toHaveBeenCalledWith(err);
  });

  it('answers 204 after a deletion and 404 when nothing was deleted', async () => {
    thirdPartyModel.remove.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    const ok = mockRes();
    await thirdParties.remove({ params: { id: 1 }, user: USER }, ok, jest.fn());
    expect(ok.status).toHaveBeenCalledWith(204);
    const missing = mockRes();
    await thirdParties.remove({ params: { id: 2 }, user: USER, headers: {} }, missing, jest.fn());
    expect(missing.status).toHaveBeenCalledWith(404);
  });
});

describe('billingItemController', () => {
  it('lists the catalogue', async () => {
    billingItemModel.findPaginated.mockResolvedValue({ data: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } });
    const res = mockRes();
    await billingItems.list({ query: {} }, res, jest.fn());
    expect(body(res).data.billing_items).toEqual([]);
  });

  it('returns the counts by nature with the list (filter cards)', async () => {
    const counts = { total: 5, prestation: 2, debours: 2, caution: 1 };
    billingItemModel.findPaginated.mockResolvedValue({ data: [], pagination: { page: 1, limit: 10, total: 5, totalPages: 1 }, counts });
    const res = mockRes();
    await billingItems.list({ query: {} }, res, jest.fn());
    expect(body(res).data.counts).toEqual(counts);
  });

  it('records nature and account in the audit trail of a creation', async () => {
    billingItemModel.create.mockResolvedValue({ id: 3, code: 'X1', label: 'X', nature: 'debours', account_number: '4711' });
    const res = mockRes();
    await billingItems.create({ body: {}, user: USER }, res, jest.fn());
    const spec = audit.record.mock.calls[0][1];
    expect(spec.details({ code: 'X1', label: 'X', nature: 'debours', account_number: '4711' })).toEqual({
      code: 'X1',
      label: 'X',
      nature: 'debours',
      account_number: '4711',
    });
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it('answers 404 when updating or deleting an unknown item', async () => {
    billingItemModel.update.mockResolvedValue(undefined);
    billingItemModel.remove.mockResolvedValue(undefined);
    const updated = mockRes();
    await billingItems.update({ params: { id: 8 }, body: { label: 'Y' }, user: USER, headers: {} }, updated, jest.fn());
    expect(updated.status).toHaveBeenCalledWith(404);
    const removed = mockRes();
    await billingItems.remove({ params: { id: 8 }, user: USER, headers: {} }, removed, jest.fn());
    expect(body(removed).error).toBe('Libellé introuvable.');
  });
});

describe('settingController', () => {
  it('returns the overview of the settings', async () => {
    settingsService.overview.mockResolvedValue({ today: '2026-11-02' });
    const res = mockRes();
    await settings.overview({}, res, jest.fn());
    expect(body(res).data).toEqual({ today: '2026-11-02' });
  });

  it('returns the versions of a setting', async () => {
    settingsService.history.mockResolvedValue([{ id: 1 }]);
    const res = mockRes();
    await settings.history({ params: { key: 'vat' } }, res, jest.fn());
    expect(settingsService.history).toHaveBeenCalledWith('vat');
    expect(body(res).data).toEqual({ versions: [{ id: 1 }] });
  });

  it('adds a version as the connected admin, inside the audited transaction', async () => {
    settingsService.addVersion.mockResolvedValue({ id: 5, key: 'vat', effective_from: '2027-01-01' });
    const req = {
      params: { key: 'vat' },
      body: { value: { base_rate_bp: 1800, additional_pct: 10 }, effective_from: '2027-01-01' },
      user: USER,
    };
    const res = mockRes();
    await settings.addVersion(req, res, jest.fn());
    expect(settingsService.addVersion).toHaveBeenCalledWith(USER, 'vat', req.body.value, '2027-01-01', 'trx');
    expect(audit.record.mock.calls[0][1]).toMatchObject({ action: 'setting.update', resourceId: 'vat' });
    expect(res.status).toHaveBeenCalledWith(201);
  });
});
