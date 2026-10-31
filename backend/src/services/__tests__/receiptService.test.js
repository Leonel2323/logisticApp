// Encaissements : règles du service sur des modèles simulés (aucune base).
jest.mock('../../config/db', () => jest.fn());
jest.mock('../../models/billingFileModel');
jest.mock('../../models/receiptModel');

const fileModel = require('../../models/billingFileModel');
const receiptModel = require('../../models/receiptModel');
const service = require('../receiptService');

const ACTOR = { id: 4 };
const TRX = { name: 'trx' };
const FILE = { id: 12, status: 'facture', client_id: 3 };
const NONE = { invoiced: 0, provisions: 0, settlements: 0, refunds: 0 };
const input = (extra = {}) => ({ kind: 'reglement', amount: 100000, received_on: '2026-11-10', method: 'virement', reference: 'VIR-1', ...extra });

const withTotals = (totals, file = FILE) => {
  fileModel.lockById.mockResolvedValue(file);
  receiptModel.totalsForFile.mockResolvedValue({ ...NONE, ...totals });
};

beforeEach(() => {
  jest.resetAllMocks();
  receiptModel.insert.mockImplementation(async (data) => ({ id: 30, ...data }));
});

describe('create', () => {
  it('records a settlement for the client of the file, as the connected user, inside the transaction', async () => {
    withTotals({ invoiced: 500000 });
    const receipt = await service.create(ACTOR, 12, input({ reference: '  VIR-1  ', note: '' }), TRX);
    expect(receiptModel.insert).toHaveBeenCalledWith(
      { file_id: 12, client_id: 3, kind: 'reglement', amount: 100000, received_on: '2026-11-10', method: 'virement', reference: 'VIR-1', note: null, created_by: 4 },
      TRX
    );
    expect(receipt.id).toBe(30);
  });

  it('answers 404 for an unknown file', async () => {
    fileModel.lockById.mockResolvedValue(undefined);
    await expect(service.create(ACTOR, 99, input(), TRX)).rejects.toMatchObject({ status: 404, message: 'Dossier introuvable.' });
  });

  it('refuses a settlement on a file that is not invoiced', async () => {
    withTotals({}, { ...FILE, status: 'ouvert' });
    await expect(service.create(ACTOR, 12, input(), TRX)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/facturé/) });
  });

  it('accepts a provision on an open or invoiced file, never on a cancelled one', async () => {
    withTotals({}, { ...FILE, status: 'ouvert' });
    await expect(service.create(ACTOR, 12, input({ kind: 'provision' }), TRX)).resolves.toBeDefined();
    withTotals({ invoiced: 1000 }, FILE);
    await expect(service.create(ACTOR, 12, input({ kind: 'provision' }), TRX)).resolves.toBeDefined();
    withTotals({}, { ...FILE, status: 'annule' });
    await expect(service.create(ACTOR, 12, input({ kind: 'provision' }), TRX)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/annulé/) });
  });

  it('refunds at most the excess received, never more', async () => {
    withTotals({ invoiced: 800000, provisions: 1000000 });
    await expect(service.create(ACTOR, 12, input({ kind: 'remboursement', amount: 200000 }), TRX)).resolves.toBeDefined();
    await expect(service.create(ACTOR, 12, input({ kind: 'remboursement', amount: 200001 }), TRX)).rejects.toMatchObject({
      status: 409,
      message: 'Remboursement trop élevé : le client n’a que 200 000 FCFA à recevoir.',
    });
  });

  it('refunds nothing when nothing is due to the client', async () => {
    withTotals({ invoiced: 800000, settlements: 300000 });
    await expect(service.create(ACTOR, 12, input({ kind: 'remboursement', amount: 1 }), TRX)).rejects.toMatchObject({
      status: 409,
      message: 'Aucun trop-perçu à rembourser sur ce dossier.',
    });
  });

  it('can refund what was received on a cancelled file', async () => {
    withTotals({ provisions: 250000 }, { ...FILE, status: 'annule' });
    await expect(service.create(ACTOR, 12, input({ kind: 'remboursement', amount: 250000 }), TRX)).resolves.toBeDefined();
  });
});

describe('reverse', () => {
  const RECEIPT = { id: 30, file_id: 12, kind: 'provision', amount: 300000, reversed_at: null };

  beforeEach(() => {
    receiptModel.findById.mockResolvedValue(RECEIPT);
    receiptModel.lockById.mockResolvedValue(RECEIPT);
    fileModel.lockById.mockResolvedValue(FILE);
    receiptModel.markReversed.mockImplementation(async (id, data) => ({ ...RECEIPT, ...data }));
  });

  it('reverses with a reason, the author and the time, inside the transaction', async () => {
    receiptModel.totalsForFile.mockResolvedValue({ ...NONE, invoiced: 100000, provisions: 300000 });
    const result = await service.reverse(ACTOR, 30, 'Saisie en double', TRX);
    expect(fileModel.lockById).toHaveBeenCalledWith(12, TRX);
    expect(receiptModel.markReversed).toHaveBeenCalledWith(30, { reverse_reason: 'Saisie en double', reversed_at: expect.any(Date), reversed_by: 4 }, TRX);
    expect(result.reverse_reason).toBe('Saisie en double');
  });

  it('answers 404 for an unknown receipt and 409 for one already reversed', async () => {
    receiptModel.findById.mockResolvedValue(undefined);
    await expect(service.reverse(ACTOR, 30, 'Saisie en double', TRX)).rejects.toMatchObject({ status: 404, message: 'Encaissement introuvable.' });
    receiptModel.findById.mockResolvedValue(RECEIPT);
    receiptModel.lockById.mockResolvedValue({ ...RECEIPT, reversed_at: new Date() });
    await expect(service.reverse(ACTOR, 30, 'Saisie en double', TRX)).rejects.toMatchObject({ status: 409, message: 'Encaissement déjà annulé.' });
  });

  it('keeps the books honest: a provision already refunded cannot be reversed before its refund', async () => {
    receiptModel.totalsForFile.mockResolvedValue({ ...NONE, provisions: 300000, refunds: 200000 });
    await expect(service.reverse(ACTOR, 30, 'Saisie en double', TRX)).rejects.toMatchObject({
      status: 409,
      message: 'Annulez d’abord les remboursements de ce dossier : ils dépasseraient ce qui reste encaissé.',
    });
    expect(receiptModel.markReversed).not.toHaveBeenCalled();
  });

  it('reverses a refund freely (money is owed to the client again)', async () => {
    const refund = { ...RECEIPT, kind: 'remboursement', amount: 200000 };
    receiptModel.findById.mockResolvedValue(refund);
    receiptModel.lockById.mockResolvedValue(refund);
    receiptModel.totalsForFile.mockResolvedValue({ ...NONE, provisions: 300000, refunds: 200000 });
    await expect(service.reverse(ACTOR, 30, 'Remboursement non effectué', TRX)).resolves.toBeDefined();
  });
});
