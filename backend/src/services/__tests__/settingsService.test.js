jest.mock('../../models/settingModel', () => ({
  findCurrent: jest.fn(),
  findAllCurrent: jest.fn(),
  findUpcoming: jest.fn(),
  findHistory: jest.fn(),
  insert: jest.fn(),
}));
jest.mock('../../validations/dates', () => ({
  ...jest.requireActual('../../validations/dates'),
  todayInDouala: jest.fn(() => '2026-11-02'),
}));

const settingModel = require('../../models/settingModel');
const settings = require('../settingsService');

const ADMIN = { id: 1, role: 'admin' };
const row = (key, value, effectiveFrom = '2026-01-01', extra = {}) => ({
  id: 1,
  key,
  value,
  effective_from: effectiveFrom,
  created_by: null,
  created_at: '2026-10-31T00:00:00Z',
  ...extra,
});

afterEach(() => jest.clearAllMocks());

describe('getCurrent', () => {
  it('returns the value in force on the given day', async () => {
    settingModel.findCurrent.mockResolvedValue(row('vat', { base_rate_bp: 1750, additional_pct: 10 }));
    await expect(settings.getCurrent('vat', '2026-11-02')).resolves.toEqual({ base_rate_bp: 1750, additional_pct: 10 });
    expect(settingModel.findCurrent).toHaveBeenCalledWith('vat', '2026-11-02', undefined);
  });

  it('fails loudly when a setting is missing: no silent default for a tax rate', async () => {
    settingModel.findCurrent.mockResolvedValue(undefined);
    await expect(settings.getCurrent('vat', '2026-11-02')).rejects.toThrow('Paramètre « vat » absent');
  });
});

describe('overview', () => {
  it('lists every setting with its current value, its date and any scheduled change', async () => {
    settingModel.findAllCurrent.mockResolvedValue([
      row('vat', { base_rate_bp: 1750, additional_pct: 10 }),
      row('alert_thresholds', { unpaid_days: 30, missing_receipt_days: 7, caution_days: 60 }),
      row('legal_identity', { company_name: 'SOBRO SARL', is_example: true }),
      row('billing_start_date', { date: '2027-01-01' }),
    ]);
    settingModel.findUpcoming.mockResolvedValue([row('vat', { base_rate_bp: 1800, additional_pct: 10 }, '2027-01-01')]);

    const result = await settings.overview();

    expect(result.vat).toEqual({
      value: { base_rate_bp: 1750, additional_pct: 10 },
      effective_from: '2026-01-01',
      effective_rate: 19.25,
      upcoming: { value: { base_rate_bp: 1800, additional_pct: 10 }, effective_from: '2027-01-01', effective_rate: 19.8 },
    });
    expect(result.legal_identity.value.is_example).toBe(true);
    expect(result.billing_start_date.started).toBe(false);
    expect(result.today).toBe('2026-11-02');
  });
});

describe('addVersion', () => {
  const VAT = { base_rate_bp: 1800, additional_pct: 10 };

  beforeEach(() => {
    settingModel.insert.mockImplementation(async (data) => ({ id: 9, created_at: 'now', ...data }));
    settingModel.findCurrent.mockResolvedValue(row('billing_start_date', { date: '2027-01-01' }));
  });

  it('adds a new dated version, written by the admin, without touching the previous one', async () => {
    const version = await settings.addVersion(ADMIN, 'vat', VAT, '2027-01-01', 'trx');
    expect(settingModel.insert).toHaveBeenCalledWith(
      { key: 'vat', value: VAT, effective_from: '2027-01-01', created_by: 1 },
      'trx'
    );
    expect(version.effective_from).toBe('2027-01-01');
  });

  it('refuses a past effective date: documents already issued keep their rate', async () => {
    await expect(settings.addVersion(ADMIN, 'vat', VAT, '2026-11-01', 'trx')).rejects.toMatchObject({
      status: 400,
      message: "La date d'effet ne peut pas être antérieure à aujourd'hui (2026-11-02).",
    });
    expect(settingModel.insert).not.toHaveBeenCalled();
  });

  it('validates the value of the key and explains what is wrong', async () => {
    await expect(settings.addVersion(ADMIN, 'vat', { base_rate_bp: -1, additional_pct: 10 }, '2026-11-02', 'trx')).rejects.toMatchObject({
      status: 400,
    });
  });

  it('clears the example flag once the admin saves the legal identity', async () => {
    const identity = {
      company_name: 'SOBRO SARL',
      niu: 'm012345678901a',
      rccm: 'RC/DLA/2015/B/1234',
      address: 'Akwa',
      city: 'Douala',
    };
    await settings.addVersion(ADMIN, 'legal_identity', identity, '2026-11-02', 'trx');
    expect(settingModel.insert.mock.calls[0][0].value).toEqual({ ...identity, niu: 'M012345678901A', is_example: false });
  });

  it('refuses to move the start date once billing has started', async () => {
    settingModel.findCurrent.mockResolvedValue(row('billing_start_date', { date: '2026-11-01' }));
    await expect(
      settings.addVersion(ADMIN, 'billing_start_date', { date: '2027-01-01' }, '2026-11-02', 'trx')
    ).rejects.toMatchObject({
      status: 409,
      message: 'La facturation a démarré le 2026-11-01 : sa date de démarrage ne change plus.',
    });
  });

  it('accepts an immediate start: billing in service from today', async () => {
    const version = await settings.addVersion(ADMIN, 'billing_start_date', { date: '2026-11-02' }, '2026-11-02', 'trx');
    expect(version.value).toEqual({ date: '2026-11-02' });
  });

  it('refuses a start date in the past (documents already issued keep their status)', async () => {
    await expect(
      settings.addVersion(ADMIN, 'billing_start_date', { date: '2026-11-01' }, '2026-11-02', 'trx')
    ).rejects.toMatchObject({ status: 400, message: 'La date de démarrage ne peut pas être antérieure à aujourd’hui.' });
  });
});

describe('history', () => {
  it('returns every version of a setting, newest first, as stored', async () => {
    settingModel.findHistory.mockResolvedValue([row('vat', { base_rate_bp: 1750, additional_pct: 10 })]);
    await expect(settings.history('vat')).resolves.toHaveLength(1);
    expect(settingModel.findHistory).toHaveBeenCalledWith('vat');
  });
});
