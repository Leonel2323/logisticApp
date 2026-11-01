// Dossiers DEB : règles du service sur des modèles simulés (aucune base).
jest.mock('../../config/db', () => jest.fn());
jest.mock('../../models/billingFileModel');
jest.mock('../../models/billingItemModel');
jest.mock('../../models/thirdPartyModel');
jest.mock('../../models/invoiceModel');
jest.mock('../../models/receiptModel');
jest.mock('../counterService');
jest.mock('../settingsService');
jest.mock('../../validations/dates', () => ({ ...jest.requireActual('../../validations/dates'), todayInDouala: () => '2026-11-10' }));

const fileModel = require('../../models/billingFileModel');
const billingItemModel = require('../../models/billingItemModel');
const thirdPartyModel = require('../../models/thirdPartyModel');
const invoiceModel = require('../../models/invoiceModel');
const receiptModel = require('../../models/receiptModel');
const counter = require('../counterService');
const settingsService = require('../settingsService');
const service = require('../billingFileService');

const ACTOR = { id: 4 };
const TRX = { name: 'trx' };
const OPEN_FILE = { id: 12, number: 'DEB2600003', status: 'ouvert', client_id: 3, booking_id: 9 };
const CUSTOMS_ITEM = { id: 2, label: 'Droits de douane', nature: 'debours', allowed_receipt_types: ['quittance_tresor'], active: true };
const TRESOR = { id: 7, name: 'Trésor public', active: true };

beforeEach(() => {
  jest.resetAllMocks();
  fileModel.findClient.mockResolvedValue({ id: 3, name: 'KREW' });
  fileModel.findActiveBooking.mockResolvedValue({ id: 9, booking_number: 'ZU1400003', client_id: 3 });
  fileModel.lockContainers.mockResolvedValue([]);
  fileModel.findTakenContainers.mockResolvedValue([]);
  fileModel.insert.mockImplementation(async (data) => ({ id: 12, ...data }));
  fileModel.update.mockImplementation(async (id, data) => ({ ...OPEN_FILE, ...data }));
  fileModel.lockById.mockResolvedValue(OPEN_FILE);
  fileModel.containerIdsOf.mockResolvedValue([]);
  counter.next.mockResolvedValue('DEB2600003');
});

describe('create', () => {
  it('numbers the file DEB in the transaction, on the day of opening at Douala, and attaches its containers', async () => {
    fileModel.lockContainers.mockResolvedValue([
      { id: 5, container_number: 'MSCU1234565', booking_id: 9 },
      { id: 6, container_number: 'MSCU7654321', booking_id: 9 },
    ]);
    const file = await service.create(ACTOR, { client_id: 3, booking_id: 9, container_ids: [5, 6], bl_number: 'BL1' }, TRX);
    expect(counter.next).toHaveBeenCalledWith(TRX, 'DEB', '2026-11-10');
    expect(fileModel.insert).toHaveBeenCalledWith(
      { number: 'DEB2600003', client_id: 3, booking_id: 9, bl_number: 'BL1', opened_on: '2026-11-10', created_by: 4 },
      TRX
    );
    expect(fileModel.replaceContainers).toHaveBeenCalledWith(12, [5, 6], TRX);
    expect(file.number).toBe('DEB2600003');
  });

  it('refuses an unknown client before consuming a number', async () => {
    fileModel.findClient.mockResolvedValue(undefined);
    await expect(service.create(ACTOR, { client_id: 99, container_ids: [] }, TRX)).rejects.toMatchObject({
      status: 400,
      message: "Le client #99 n'existe pas.",
    });
    expect(counter.next).not.toHaveBeenCalled();
  });

  it('refuses a deleted or unknown booking', async () => {
    fileModel.findActiveBooking.mockResolvedValue(undefined);
    await expect(service.create(ACTOR, { client_id: 3, booking_id: 9, container_ids: [] }, TRX)).rejects.toMatchObject({
      status: 400,
      message: 'Le booking #9 n’existe pas ou a été supprimé.',
    });
  });

  it('requires the booking of the containers, and containers of that booking', async () => {
    await expect(service.create(ACTOR, { client_id: 3, container_ids: [5] }, TRX)).rejects.toMatchObject({
      status: 400,
      message: 'Choisissez le booking des conteneurs du dossier.',
    });
    fileModel.lockContainers.mockResolvedValue([{ id: 5, container_number: 'MSCU1234565', booking_id: 8 }]);
    await expect(service.create(ACTOR, { client_id: 3, booking_id: 9, container_ids: [5] }, TRX)).rejects.toMatchObject({
      status: 400,
      message: 'Le conteneur MSCU1234565 n’appartient pas au booking ZU1400003.',
    });
  });

  it('refuses a client other than the client of the booking, before consuming a number', async () => {
    await expect(service.create(ACTOR, { client_id: 8, booking_id: 9, container_ids: [] }, TRX)).rejects.toMatchObject({
      status: 400,
      message: 'Le dossier doit être au nom du client du booking ZU1400003.',
    });
    expect(counter.next).not.toHaveBeenCalled();
    expect(fileModel.insert).not.toHaveBeenCalled();
  });

  it('accepts any client for a file without booking, or for a booking without client', async () => {
    await service.create(ACTOR, { client_id: 8, container_ids: [] }, TRX);
    expect(fileModel.findActiveBooking).not.toHaveBeenCalled();
    fileModel.findActiveBooking.mockResolvedValue({ id: 9, booking_number: 'ZU1400003', client_id: null });
    await expect(service.create(ACTOR, { client_id: 8, booking_id: 9, container_ids: [] }, TRX)).resolves.toMatchObject({ client_id: 8 });
  });

  it('refuses an unknown container', async () => {
    fileModel.lockContainers.mockResolvedValue([]);
    await expect(service.create(ACTOR, { client_id: 3, booking_id: 9, container_ids: [5] }, TRX)).rejects.toMatchObject({
      status: 400,
      message: 'Conteneur introuvable : il a peut-être été supprimé.',
    });
  });

  it('refuses a container already in another file that is not cancelled', async () => {
    fileModel.lockContainers.mockResolvedValue([{ id: 5, container_number: 'MSCU1234565', booking_id: 9 }]);
    fileModel.findTakenContainers.mockResolvedValue([{ container_number: 'MSCU1234565', number: 'DEB2600001' }]);
    await expect(service.create(ACTOR, { client_id: 3, booking_id: 9, container_ids: [5] }, TRX)).rejects.toMatchObject({
      status: 409,
      message: 'Le conteneur MSCU1234565 figure déjà dans le dossier DEB2600001.',
    });
    expect(fileModel.findTakenContainers).toHaveBeenCalledWith([5], null, TRX);
  });
});

describe('update', () => {
  it('returns 404 for an unknown file', async () => {
    fileModel.lockById.mockResolvedValue(undefined);
    await expect(service.update(ACTOR, 12, { vessel: 'X' }, TRX)).rejects.toMatchObject({ status: 404, message: 'Dossier introuvable.' });
  });

  it('refuses any change on a cancelled file', async () => {
    fileModel.lockById.mockResolvedValue({ ...OPEN_FILE, status: 'annule' });
    await expect(service.update(ACTOR, 12, { vessel: 'X' }, TRX)).rejects.toMatchObject({
      status: 409,
      message: 'Dossier annulé : il ne change plus.',
    });
  });

  it('writes the changed fields only and keeps the containers when they are not sent', async () => {
    await service.update(ACTOR, 12, { vessel: 'MSC ANNA' }, TRX);
    expect(fileModel.update).toHaveBeenCalledWith(12, { vessel: 'MSC ANNA' }, TRX);
    expect(fileModel.replaceContainers).not.toHaveBeenCalled();
    expect(fileModel.lockContainers).not.toHaveBeenCalled();
    expect(fileModel.findActiveBooking).not.toHaveBeenCalled();
  });

  it('refuses a new client that is not the client of the kept booking', async () => {
    await expect(service.update(ACTOR, 12, { client_id: 8 }, TRX)).rejects.toMatchObject({
      status: 400,
      message: 'Le dossier doit être au nom du client du booking ZU1400003.',
    });
    expect(fileModel.findActiveBooking).toHaveBeenCalledWith(9, TRX);
    expect(fileModel.update).not.toHaveBeenCalled();
  });

  it('refuses a new booking whose client is not the client of the file', async () => {
    fileModel.findActiveBooking.mockResolvedValue({ id: 10, booking_number: 'ZU2', client_id: 5 });
    await expect(service.update(ACTOR, 12, { booking_id: 10 }, TRX)).rejects.toMatchObject({
      status: 400,
      message: 'Le dossier doit être au nom du client du booking ZU2.',
    });
    expect(fileModel.update).not.toHaveBeenCalled();
  });

  it('accepts a new booking and its client together, and a client change on a file without booking', async () => {
    fileModel.findActiveBooking.mockResolvedValue({ id: 10, booking_number: 'ZU2', client_id: 5 });
    fileModel.findClient.mockResolvedValue({ id: 5 });
    await service.update(ACTOR, 12, { booking_id: 10, client_id: 5 }, TRX);
    expect(fileModel.update).toHaveBeenCalledWith(12, { booking_id: 10, client_id: 5 }, TRX);

    fileModel.lockById.mockResolvedValue({ ...OPEN_FILE, booking_id: null });
    await service.update(ACTOR, 12, { client_id: 5 }, TRX);
    expect(fileModel.update).toHaveBeenLastCalledWith(12, { client_id: 5 }, TRX);
  });

  it('checks the kept containers against a new booking', async () => {
    fileModel.containerIdsOf.mockResolvedValue([5]);
    fileModel.findActiveBooking.mockResolvedValue({ id: 10, booking_number: 'ZU2', client_id: 3 });
    fileModel.lockContainers.mockResolvedValue([{ id: 5, container_number: 'MSCU1234565', booking_id: 9 }]);
    await expect(service.update(ACTOR, 12, { booking_id: 10 }, TRX)).rejects.toMatchObject({
      status: 400,
      message: 'Le conteneur MSCU1234565 n’appartient pas au booking ZU2.',
    });
  });

  it('refuses to clear the booking while containers remain', async () => {
    fileModel.containerIdsOf.mockResolvedValue([5]);
    await expect(service.update(ACTOR, 12, { booking_id: null }, TRX)).rejects.toMatchObject({
      status: 400,
      message: 'Choisissez le booking des conteneurs du dossier.',
    });
  });

  it('replaces the containers, ignoring this file when looking for conflicts', async () => {
    fileModel.lockContainers.mockResolvedValue([{ id: 6, container_number: 'MSCU7654321', booking_id: 9 }]);
    await service.update(ACTOR, 12, { container_ids: [6] }, TRX);
    expect(fileModel.findTakenContainers).toHaveBeenCalledWith([6], 12, TRX);
    expect(fileModel.replaceContainers).toHaveBeenCalledWith(12, [6], TRX);
    expect(fileModel.update).not.toHaveBeenCalled();
  });

  it('checks a new client', async () => {
    fileModel.findClient.mockResolvedValue(undefined);
    await expect(service.update(ACTOR, 12, { client_id: 8 }, TRX)).rejects.toMatchObject({ status: 400, message: "Le client #8 n'existe pas." });
  });
});

describe('cancel', () => {
  it('cancels an open file with its reason, date and author', async () => {
    await service.cancel(ACTOR, 12, 'Doublon du dossier DEB2600002', TRX);
    expect(fileModel.update).toHaveBeenCalledWith(
      12,
      { status: 'annule', cancel_reason: 'Doublon du dossier DEB2600002', cancelled_at: expect.any(Date), cancelled_by: 4 },
      TRX
    );
  });

  it('asks to cancel the invoice of an invoiced file first', async () => {
    fileModel.lockById.mockResolvedValue({ ...OPEN_FILE, status: 'facture' });
    await expect(service.cancel(ACTOR, 12, 'Erreur de client', TRX)).rejects.toMatchObject({
      status: 409,
      message: 'Dossier facturé : annulez d’abord sa facture.',
    });
  });

  it('refuses to cancel a file twice', async () => {
    fileModel.lockById.mockResolvedValue({ ...OPEN_FILE, status: 'annule' });
    await expect(service.cancel(ACTOR, 12, 'Encore une fois', TRX)).rejects.toMatchObject({
      status: 409,
      message: 'Dossier annulé : il ne change plus.',
    });
  });
});

describe('lines', () => {
  beforeEach(() => {
    billingItemModel.findById.mockResolvedValue(CUSTOMS_ITEM);
    thirdPartyModel.findById.mockResolvedValue(TRESOR);
    fileModel.insertLine.mockImplementation(async (data) => ({ id: 30, ...data }));
    fileModel.updateLine.mockImplementation(async (fileId, lineId, data) => ({ id: lineId, ...data }));
  });

  it('adds a line built from the catalogue label, with its author', async () => {
    const line = await service.addLine(
      ACTOR,
      12,
      { item_id: 2, third_party_id: 7, actual_amount: 9880593, receipt_type: 'quittance_tresor', receipt_ref: 'QT1' },
      TRX
    );
    expect(fileModel.insertLine).toHaveBeenCalledWith(
      expect.objectContaining({ file_id: 12, item_id: 2, nature: 'debours', label: 'Droits de douane', created_by: 4 }),
      TRX
    );
    expect(line.actual_amount).toBe(9880593);
  });

  it('refuses a line on a cancelled file', async () => {
    fileModel.lockById.mockResolvedValue({ ...OPEN_FILE, status: 'annule' });
    await expect(service.addLine(ACTOR, 12, { item_id: 2, third_party_id: 7 }, TRX)).rejects.toMatchObject({
      status: 409,
      message: 'Dossier annulé : ses lignes ne changent plus.',
    });
  });

  it('refuses an unknown label or third party', async () => {
    billingItemModel.findById.mockResolvedValue(undefined);
    await expect(service.addLine(ACTOR, 12, { item_id: 2 }, TRX)).rejects.toMatchObject({ status: 400, message: 'Libellé du catalogue introuvable.' });
    billingItemModel.findById.mockResolvedValue(CUSTOMS_ITEM);
    thirdPartyModel.findById.mockResolvedValue(undefined);
    await expect(service.addLine(ACTOR, 12, { item_id: 2, third_party_id: 70 }, TRX)).rejects.toMatchObject({
      status: 400,
      message: 'Tiers introuvable.',
    });
  });

  it('changes a line of the file, checked as a whole with its label', async () => {
    fileModel.findLine.mockResolvedValue({ id: 30, file_id: 12, item_id: 2, nature: 'debours', third_party_id: 7, quantity: 1, estimated_amount: 100 });
    await service.updateLine(ACTOR, 12, 30, { actual_amount: 120, receipt_type: 'quittance_tresor', receipt_ref: 'Q9' }, TRX);
    expect(fileModel.updateLine).toHaveBeenCalledWith(
      12,
      30,
      expect.objectContaining({ actual_amount: 120, estimated_amount: 100, receipt_ref: 'Q9', third_party_id: 7 }),
      TRX
    );
    expect(fileModel.updateLine.mock.calls[0][2]).not.toHaveProperty('item_id');
  });

  it('returns 404 for a line of another file', async () => {
    fileModel.findLine.mockResolvedValue(undefined);
    await expect(service.updateLine(ACTOR, 12, 31, { estimated_amount: 1 }, TRX)).rejects.toMatchObject({ status: 404, message: 'Ligne introuvable.' });
    await expect(service.removeLine(ACTOR, 12, 31, TRX)).rejects.toMatchObject({ status: 404, message: 'Ligne introuvable.' });
  });

  it('adds a disbursement or a deposit to an invoiced file (complementary invoice), never a service', async () => {
    fileModel.lockById.mockResolvedValue({ ...OPEN_FILE, status: 'facture' });
    await service.addLine(ACTOR, 12, { item_id: 2, third_party_id: 7 }, TRX);
    expect(fileModel.insertLine).toHaveBeenCalled();

    billingItemModel.findById.mockResolvedValue({ id: 1, label: 'Liquidation', nature: 'prestation', allowed_receipt_types: [], active: true });
    await expect(service.addLine(ACTOR, 12, { item_id: 1, unit_price: 1000 }, TRX)).rejects.toMatchObject({
      status: 409,
      message: 'Dossier facturé : seuls un débours ou une caution s’ajoutent, pour une facture complémentaire.',
    });
  });

  it('freezes an invoiced line, except the recovery date of a deposit', async () => {
    const invoiced = { id: 30, file_id: 12, item_id: 3, nature: 'caution', third_party_id: 7, quantity: 1, actual_amount: 500, receipt_type: 'recu_armateur', receipt_ref: 'C1', invoice_id: 40 };
    fileModel.lockById.mockResolvedValue({ ...OPEN_FILE, status: 'facture' });
    fileModel.findLine.mockResolvedValue(invoiced);
    billingItemModel.findById.mockResolvedValue({ id: 3, label: 'Caution conteneur', nature: 'caution', allowed_receipt_types: ['recu_armateur'], active: true });

    await expect(service.updateLine(ACTOR, 12, 30, { actual_amount: 600 }, TRX)).rejects.toMatchObject({
      status: 409,
      message: 'Ligne facturée : elle ne change plus (seule la date de récupération d’une caution s’enregistre encore).',
    });
    await service.updateLine(ACTOR, 12, 30, { recovered_at: '2026-12-01' }, TRX);
    expect(fileModel.updateLine).toHaveBeenCalledWith(12, 30, { recovered_at: '2026-12-01' }, TRX);

    await expect(service.removeLine(ACTOR, 12, 30, TRX)).rejects.toMatchObject({ status: 409, message: 'Ligne facturée : elle ne se retire plus.' });
    expect(fileModel.deleteLine).not.toHaveBeenCalled();
  });

  it('records a recovery date only on a paid deposit, even invoiced', async () => {
    fileModel.findLine.mockResolvedValue({ id: 30, file_id: 12, item_id: 2, nature: 'debours', third_party_id: 7, quantity: 1, actual_amount: 500, receipt_type: 'quittance_tresor', receipt_ref: 'Q', invoice_id: 40 });
    await expect(service.updateLine(ACTOR, 12, 30, { recovered_at: '2026-12-01' }, TRX)).rejects.toMatchObject({
      status: 400,
      message: 'Seule une caution payée se récupère.',
    });
  });

  it('removes a line of an open file', async () => {
    fileModel.findLine.mockResolvedValue({ id: 30, file_id: 12, label: 'Droits de douane' });
    await expect(service.removeLine(ACTOR, 12, 30, TRX)).resolves.toMatchObject({ id: 30, label: 'Droits de douane' });
    expect(fileModel.deleteLine).toHaveBeenCalledWith(12, 30, TRX);
  });
});

describe('detail', () => {
  it('adds the justification of each line and the summary with the VAT in force', async () => {
    settingsService.getCurrent.mockResolvedValue({ base_rate_bp: 1750, additional_pct: 10 });
    fileModel.findDetail.mockResolvedValue({
      ...OPEN_FILE,
      lines: [
        { id: 1, nature: 'prestation', actual_amount: 100000, estimated_amount: null },
        { id: 2, nature: 'debours', actual_amount: 5000, estimated_amount: 6000, receipt_type: null, receipt_ref: null },
      ],
    });
    invoiceModel.findByFile.mockResolvedValue([{ id: 40, number: 'SPC2600001', kind: 'principale', status: 'emise' }]);
    receiptModel.findByFile.mockResolvedValue([{ id: 5, kind: 'provision', amount: 300000 }]);
    receiptModel.totalsForFile.mockResolvedValue({ invoiced: 1000000, provisions: 300000, settlements: 0, refunds: 0 });
    const detail = await service.detail(12);
    expect(detail.invoices).toEqual([{ id: 40, number: 'SPC2600001', kind: 'principale', status: 'emise' }]);
    expect(detail.receipts).toEqual([{ id: 5, kind: 'provision', amount: 300000 }]);
    expect(detail.payment).toMatchObject({ status: null, invoiced: 1000000, provisions: 300000, balance: 700000 });
    expect(detail.lines.map((line) => line.justified)).toEqual([true, false]);
    expect(detail.summary.actual.total).toBe(100000);
    expect(detail.summary.totals.vat_amount).toBe(19250);
    expect(detail.vat).toEqual({ base_rate_bp: 1750, additional_pct: 10, effective_rate: 19.25 });
  });

  it('returns 404 for an unknown file', async () => {
    fileModel.findDetail.mockResolvedValue(null);
    await expect(service.detail(99)).rejects.toMatchObject({ status: 404, message: 'Dossier introuvable.' });
  });
});
