// Factures : émission, annulation, vérification, sur des modèles simulés (aucune base).
jest.mock('../../config/db', () => jest.fn());
jest.mock('../../models/invoiceModel');
jest.mock('../../models/billingFileModel');
jest.mock('../../models/receiptModel');
jest.mock('../counterService');
jest.mock('../settingsService');
jest.mock('../../utils/shareToken', () => ({ ...jest.requireActual('../../utils/shareToken'), generateVerificationCode: () => 'ABCDEFGH2345' }));
jest.mock('../../validations/dates', () => ({ ...jest.requireActual('../../validations/dates'), todayInDouala: () => '2026-11-10' }));

const invoiceModel = require('../../models/invoiceModel');
const fileModel = require('../../models/billingFileModel');
const receiptModel = require('../../models/receiptModel');
const counter = require('../counterService');
const settingsService = require('../settingsService');
const service = require('../invoiceService');

const ACTOR = { id: 4 };
const TRX = { name: 'trx' };
const VAT = { base_rate_bp: 1750, additional_pct: 10 };
const IDENTITY = { company_name: 'SOBRO SARL', niu: 'M012345678901A', is_example: false };
const CLIENT = { id: 7, code: 'CLI0007', name: 'KREW', type: 'imp_exp', niu: 'M012345678901B', rccm: 'RC/DLA/2020/B/1', cni_number: null };
const SERVICE_LINE = { id: 1, label: 'Liquidation', nature: 'prestation', account_number: '706', quantity: 2, unit_price: 25000, actual_amount: 50000, invoice_id: null };
const OUTLAY_LINE = {
  id: 2,
  label: 'Droits de douane',
  nature: 'debours',
  account_number: '4711',
  quantity: 1,
  unit_price: null,
  actual_amount: 9880593,
  third_party_name: 'Trésor public',
  receipt_type: 'quittance_tresor',
  receipt_ref: 'QT-118',
  receipt_date: '2026-11-08',
  invoice_id: null,
};
const FILE = {
  id: 12,
  number: 'DEB2600003',
  status: 'ouvert',
  client_id: 7,
  opened_on: '2026-11-02',
  bl_number: 'MEDU1234567',
  client: CLIENT,
  booking: { id: 9, booking_number: 'ZU1400003', shipping_company: 'MSC' },
  containers: [{ id: 5, container_number: 'MSCU1234565' }],
  lines: [SERVICE_LINE, OUTLAY_LINE],
};

function settings({ identity = IDENTITY, start = '2027-01-01' } = {}) {
  settingsService.getCurrent.mockImplementation(async (key) => ({ vat: VAT, legal_identity: identity, billing_start_date: { date: start } })[key]);
}

beforeEach(() => {
  jest.resetAllMocks();
  settings();
  fileModel.findDetail.mockResolvedValue(FILE);
  fileModel.lockById.mockResolvedValue(FILE);
  counter.next.mockResolvedValue('SPC2600001');
  invoiceModel.findUserName.mockResolvedValue('Awa Manager');
  receiptModel.totalsForFile.mockResolvedValue({ invoiced: 0, provisions: 0, settlements: 0, refunds: 0 });
  invoiceModel.insert.mockImplementation(async (data) => ({ id: 30, ...data }));
  invoiceModel.findActiveComplements.mockResolvedValue([]);
  invoiceModel.update.mockImplementation(async (id, data) => ({ id, ...data }));
  invoiceModel.attachLines.mockImplementation(async (invoiceId, fileId, ids) => ids.length);
});

describe('provisions', () => {
  it('deducts the provisions received from the main invoice, in the preview and at issuance (same figures)', async () => {
    receiptModel.totalsForFile.mockResolvedValue({ invoiced: 0, provisions: 1000000, settlements: 0, refunds: 0 });
    const preview = await service.preview(12);
    expect(preview.totals).toMatchObject({ gross_total: 9940218, provisions: 1000000, net_to_pay: 8940218 });
    const invoice = await service.issue(ACTOR, 12, {}, TRX);
    expect(receiptModel.totalsForFile).toHaveBeenLastCalledWith(12, TRX);
    expect(invoice).toMatchObject({ provisions: 1000000, net_to_pay: 8940218 });
  });
});

describe('preview', () => {
  it('shows the kind, the series, the lines and the totals of the coming invoice, without consuming a number', async () => {
    const preview = await service.preview(12);

    expect(preview).toMatchObject({
      file: { id: 12, number: 'DEB2600003', status: 'ouvert' },
      kind: 'principale',
      is_specimen: true,
      series: 'SPC',
      start_date: '2027-01-01',
      vat: { base_rate_bp: 1750, additional_pct: 10, effective_rate: 19.25 },
      totals: { prestations_ht: 50000, vat_amount: 9625, debours: 9880593, gross_total: 9940218 },
      blockers: [],
      warnings: [],
    });
    expect(preview.lines.map((line) => line.id)).toEqual([1, 2]);
    expect(counter.next).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown file and 409 for a cancelled one', async () => {
    fileModel.findDetail.mockResolvedValue(null);
    await expect(service.preview(99)).rejects.toMatchObject({ status: 404, message: 'Dossier introuvable.' });
    fileModel.findDetail.mockResolvedValue({ ...FILE, status: 'annule' });
    await expect(service.preview(12)).rejects.toMatchObject({ status: 409, message: 'Dossier annulé : il ne se facture pas.' });
  });
});

describe('issue', () => {
  it('numbers a specimen SPC before the start date, freezes the lines and moves the file to invoiced', async () => {
    const invoice = await service.issue(ACTOR, 12, {}, TRX);

    expect(fileModel.lockById).toHaveBeenCalledWith(12, TRX);
    expect(fileModel.findDetail).toHaveBeenCalledWith(12, TRX);
    expect(counter.next).toHaveBeenCalledWith(TRX, 'SPC', '2026-11-10');
    const [data] = invoiceModel.insert.mock.calls[0];
    expect(data).toMatchObject({
      number: 'SPC2600001',
      verification_code: 'ABCDEFGH2345',
      file_id: 12,
      client_id: 7,
      kind: 'principale',
      is_specimen: true,
      issued_on: '2026-11-10',
      issued_by: 4,
      vat_base_rate_bp: 1750,
      vat_additional_pct: 10,
      prestations_ht: 50000,
      vat_amount: 9625,
      prestations_ttc: 59625,
      debours: 9880593,
      cautions: 0,
      gross_total: 9940218,
      provisions: 0,
      net_to_pay: 9940218,
    });
    expect(data.snapshot).toMatchObject({
      issuer: IDENTITY,
      issued_by_name: 'Awa Manager',
      client: { code: 'CLI0007', name: 'KREW', niu: 'M012345678901B' },
      file: { number: 'DEB2600003', bl_number: 'MEDU1234567', opened_on: '2026-11-02' },
      booking: { number: 'ZU1400003', shipping_company: 'MSC' },
      containers: ['MSCU1234565'],
      vat: { base_rate_bp: 1750, additional_pct: 10, effective_rate: 19.25 },
    });
    expect(invoiceModel.insertLines).toHaveBeenCalledWith(
      [
        expect.objectContaining({ invoice_id: 30, file_line_id: 1, position: 1, label: 'Liquidation', quantity: 2, unit_price: 25000, amount: 50000, account_number: '706' }),
        expect.objectContaining({ invoice_id: 30, file_line_id: 2, position: 2, third_party_name: 'Trésor public', receipt_ref: 'QT-118', amount: 9880593 }),
      ],
      TRX
    );
    expect(invoiceModel.attachLines).toHaveBeenCalledWith(30, 12, [1, 2], TRX);
    expect(fileModel.update).toHaveBeenCalledWith(12, { status: 'facture' }, TRX);
    expect(invoice.number).toBe('SPC2600001');
  });

  it('numbers a real invoice FAC from the start date on', async () => {
    settings({ start: '2026-11-10' });
    counter.next.mockResolvedValue('FAC2600001');
    await service.issue(ACTOR, 12, {}, TRX);
    expect(counter.next).toHaveBeenCalledWith(TRX, 'FAC', '2026-11-10');
    expect(invoiceModel.insert.mock.calls[0][0]).toMatchObject({ number: 'FAC2600001', is_specimen: false });
  });

  it('issues a complement for the outlays added after the main invoice, without changing the file status', async () => {
    const file = { ...FILE, status: 'facture', lines: [{ ...SERVICE_LINE, invoice_id: 29 }, { ...OUTLAY_LINE, id: 3, actual_amount: 1000 }] };
    fileModel.lockById.mockResolvedValue(file);
    fileModel.findDetail.mockResolvedValue(file);
    await service.issue(ACTOR, 12, {}, TRX);

    expect(invoiceModel.insert.mock.calls[0][0]).toMatchObject({ kind: 'complement_debours', prestations_ht: 0, vat_amount: 0, debours: 1000 });
    expect(invoiceModel.attachLines).toHaveBeenCalledWith(30, 12, [3], TRX);
    expect(fileModel.update).not.toHaveBeenCalled();
  });

  it('refuses, before consuming a number, a file with unjustified lines, listing them', async () => {
    const file = { ...FILE, lines: [SERVICE_LINE, { ...OUTLAY_LINE, receipt_type: null, receipt_ref: null }] };
    fileModel.findDetail.mockResolvedValue(file);
    await expect(service.issue(ACTOR, 12, {}, TRX)).rejects.toMatchObject({
      status: 409,
      message: '1 ligne sans pièce justificative : Droits de douane. Justifiez-les ou retirez-les du dossier.',
    });
    expect(counter.next).not.toHaveBeenCalled();
  });

  it('asks to confirm an example legal identity of FORTRANS, then issues', async () => {
    settings({ identity: { ...IDENTITY, is_example: true } });
    await expect(service.issue(ACTOR, 12, {}, TRX)).rejects.toMatchObject({
      status: 409,
      message: 'L’identité légale de FORTRANS (NIU, RCCM, banque) est encore un exemple : confirmez l’émission pour continuer.',
    });
    expect(counter.next).not.toHaveBeenCalled();

    await expect(service.issue(ACTOR, 12, { confirm_example_identity: true }, TRX)).resolves.toMatchObject({ number: 'SPC2600001' });
  });

  it('issues nothing when a line changed in the meantime', async () => {
    invoiceModel.attachLines.mockResolvedValue(1);
    await expect(service.issue(ACTOR, 12, {}, TRX)).rejects.toMatchObject({ status: 409, message: 'Le dossier a changé pendant l’émission : réessayez.' });
  });

  it('returns 404 for an unknown file and 409 for a cancelled one', async () => {
    fileModel.lockById.mockResolvedValue(undefined);
    await expect(service.issue(ACTOR, 99, {}, TRX)).rejects.toMatchObject({ status: 404 });
    fileModel.lockById.mockResolvedValue({ ...FILE, status: 'annule' });
    await expect(service.issue(ACTOR, 12, {}, TRX)).rejects.toMatchObject({ status: 409, message: 'Dossier annulé : il ne se facture pas.' });
  });
});

describe('cancel', () => {
  const ISSUED = { id: 30, number: 'FAC2600001', file_id: 12, kind: 'principale', status: 'emise' };

  beforeEach(() => {
    invoiceModel.findById.mockResolvedValue(ISSUED);
    invoiceModel.lockById.mockResolvedValue(ISSUED);
  });

  it('cancels with its reason, frees the lines and reopens the file of a main invoice (file locked first)', async () => {
    await service.cancel(ACTOR, 30, 'Erreur de client', TRX);

    expect(fileModel.lockById.mock.invocationCallOrder[0]).toBeLessThan(invoiceModel.lockById.mock.invocationCallOrder[0]);
    expect(invoiceModel.update).toHaveBeenCalledWith(
      30,
      { status: 'annulee', cancel_reason: 'Erreur de client', cancelled_at: expect.any(Date), cancelled_by: 4 },
      TRX
    );
    expect(invoiceModel.releaseLines).toHaveBeenCalledWith(30, TRX);
    expect(fileModel.update).toHaveBeenCalledWith(12, { status: 'ouvert' }, TRX);
  });

  it('keeps the file invoiced when a complement is cancelled', async () => {
    invoiceModel.lockById.mockResolvedValue({ ...ISSUED, kind: 'complement_debours' });
    invoiceModel.findById.mockResolvedValue({ ...ISSUED, kind: 'complement_debours' });
    await service.cancel(ACTOR, 30, 'Pièce erronée', TRX);
    expect(invoiceModel.releaseLines).toHaveBeenCalledWith(30, TRX);
    expect(fileModel.update).not.toHaveBeenCalled();
  });

  it('cancels the complements before the main invoice', async () => {
    invoiceModel.findActiveComplements.mockResolvedValue([{ id: 31, number: 'FAC2600002' }]);
    await expect(service.cancel(ACTOR, 30, 'Erreur de client', TRX)).rejects.toMatchObject({
      status: 409,
      message: 'Annulez d’abord la facture complémentaire FAC2600002 de ce dossier.',
    });
    expect(invoiceModel.update).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown invoice and refuses to cancel twice', async () => {
    invoiceModel.findById.mockResolvedValue(undefined);
    await expect(service.cancel(ACTOR, 99, 'Erreur', TRX)).rejects.toMatchObject({ status: 404, message: 'Facture introuvable.' });
    invoiceModel.findById.mockResolvedValue({ ...ISSUED, status: 'annulee' });
    invoiceModel.lockById.mockResolvedValue({ ...ISSUED, status: 'annulee' });
    await expect(service.cancel(ACTOR, 30, 'Erreur', TRX)).rejects.toMatchObject({ status: 409, message: 'Facture déjà annulée.' });
  });
});

describe('verify', () => {
  const STORED = {
    number: 'FAC2600001',
    verification_code: 'ABCDEFGH2345',
    status: 'emise',
    is_specimen: false,
    kind: 'principale',
    issued_on: '2026-11-10',
    gross_total: 9940218,
    net_to_pay: 9940218,
    snapshot: { client: { name: 'KREW', niu: 'M012345678901B' }, file: { number: 'DEB2600003' }, issuer: { company_name: 'SOBRO SARL' } },
  };

  it('answers the essentials of a genuine invoice', async () => {
    invoiceModel.findByNumber.mockResolvedValue(STORED);
    await expect(service.verify('FAC2600001', 'ABCDEFGH2345')).resolves.toEqual({
      number: 'FAC2600001',
      status: 'emise',
      is_specimen: false,
      kind: 'principale',
      issued_on: '2026-11-10',
      cancelled_at: null,
      issuer_name: 'SOBRO SARL',
      client_name: 'KREW',
      file_number: 'DEB2600003',
      gross_total: 9940218,
      net_to_pay: 9940218,
    });
  });

  it('gives the same answer for an unknown number and a wrong code', async () => {
    invoiceModel.findByNumber.mockResolvedValue(undefined);
    await expect(service.verify('FAC2600009', 'ABCDEFGH2345')).resolves.toBeNull();
    invoiceModel.findByNumber.mockResolvedValue(STORED);
    await expect(service.verify('FAC2600001', 'ZZZZZZZZZZZZ')).resolves.toBeNull();
  });
});

describe('invoiceService.detail — la facture dans son contexte', () => {
  it('gives the file with its booking and its payment situation, computed now', async () => {
    invoiceModel.findDetail.mockResolvedValue({
      id: 30,
      number: 'SPC2600001',
      file: { id: 12, number: 'DEB2600003', status: 'facture', booking: { id: 5, booking_number: 'DLA7761614' } },
    });
    receiptModel.totalsForFile.mockResolvedValue({ invoiced: 185400, provisions: 150000, settlements: 0, refunds: 0 });

    const invoice = await service.detail(30);

    expect(receiptModel.totalsForFile).toHaveBeenCalledWith(12);
    expect(invoice.file.booking).toEqual({ id: 5, booking_number: 'DLA7761614' });
    expect(invoice.file.payment).toMatchObject({ status: 'partiel', invoiced: 185400, paid: 150000, balance: 35400 });
  });

  it('refuses an unknown invoice', async () => {
    invoiceModel.findDetail.mockResolvedValue(null);
    await expect(service.detail(99)).rejects.toMatchObject({ status: 404, message: 'Facture introuvable.' });
  });
});
