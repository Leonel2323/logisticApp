jest.mock('../../models/cashTransactionModel', () => ({
  lockLedger: jest.fn(),
  findByIdForUpdate: jest.fn(),
  findReversalOf: jest.fn(),
  append: jest.fn(),
}));

const cashModel = require('../../models/cashTransactionModel');
const cashService = require('../cashService');

const SUPERVISOR = { id: 2, role: 'supervisor' };
const ENTRY = { transaction_type: 'OUT', amount: 15000.5, transaction_date: '2026-10-09', description: 'Carburant' };

beforeEach(() => {
  jest.clearAllMocks();
  cashModel.lockLedger.mockResolvedValue(undefined);
});

describe('recordEntry', () => {
  it('serialises the ledger, then appends the entry with its author (balance computed by the database)', async () => {
    cashModel.append.mockResolvedValue({ id: 10, ...ENTRY, balance_after: '84999.50', negative: false });

    const result = await cashService.recordEntry(SUPERVISOR, ENTRY, 'trx');

    expect(cashModel.lockLedger).toHaveBeenCalledWith('trx');
    expect(cashModel.lockLedger.mock.invocationCallOrder[0]).toBeLessThan(cashModel.append.mock.invocationCallOrder[0]);
    expect(cashModel.append).toHaveBeenCalledWith({ ...ENTRY, created_by: 2 }, 'trx');
    expect(result).toEqual({ id: 10, ...ENTRY, balance_after: '84999.50' });
  });

  it('refuses (409) an expense larger than the cash balance: the transaction is rolled back', async () => {
    cashModel.append.mockResolvedValue({ id: 10, ...ENTRY, balance_after: '-500.00', negative: true });

    await expect(cashService.recordEntry(SUPERVISOR, ENTRY, 'trx')).rejects.toMatchObject({
      status: 409,
      message: 'Solde de caisse insuffisant pour cette sortie.',
    });
  });
});

describe('reverseEntry', () => {
  const ORIGINAL = { id: 7, transaction_type: 'IN', amount: '250000.00', reversal_of: null, reference: 'REC-0007' };

  it('appends the opposite entry, same amount, linked to the original, dated today in Douala', async () => {
    jest.useFakeTimers({ now: new Date('2026-10-10T23:30:00Z') }); // déjà le 11 à Douala
    cashModel.findByIdForUpdate.mockResolvedValue(ORIGINAL);
    cashModel.findReversalOf.mockResolvedValue(undefined);
    cashModel.append.mockImplementation(async (data) => ({ id: 11, ...data, balance_after: '0.00', negative: true }));

    const result = await cashService.reverseEntry(SUPERVISOR, 7, 'Encaissement saisi deux fois', 'trx');

    expect(cashModel.lockLedger).toHaveBeenCalledWith('trx');
    expect(cashModel.append).toHaveBeenCalledWith(
      {
        transaction_type: 'OUT',
        amount: '250000.00',
        transaction_date: '2026-10-11',
        description: "Contre-écriture de l'écriture #7",
        reference: 'REC-0007',
        reversal_of: 7,
        reversal_reason: 'Encaissement saisi deux fois',
        created_by: 2,
      },
      'trx'
    );
    // Une correction n'est jamais bloquée par le solde : un solde négatif signale l'écart à expliquer.
    expect(result).toMatchObject({ id: 11, reversal_of: 7 });
    jest.useRealTimers();
  });

  it('returns null for an unknown entry', async () => {
    cashModel.findByIdForUpdate.mockResolvedValue(undefined);

    await expect(cashService.reverseEntry(SUPERVISOR, 99, 'Erreur', 'trx')).resolves.toBeNull();
    expect(cashModel.append).not.toHaveBeenCalled();
  });

  it('refuses (409) to reverse a reversal', async () => {
    cashModel.findByIdForUpdate.mockResolvedValue({ ...ORIGINAL, id: 8, reversal_of: 7 });

    await expect(cashService.reverseEntry(SUPERVISOR, 8, 'Erreur', 'trx')).rejects.toMatchObject({
      status: 409,
      message: "Une contre-écriture ne peut pas elle-même être contre-passée.",
    });
  });

  it('refuses (409) an entry already reversed', async () => {
    cashModel.findByIdForUpdate.mockResolvedValue(ORIGINAL);
    cashModel.findReversalOf.mockResolvedValue({ id: 11 });

    await expect(cashService.reverseEntry(SUPERVISOR, 7, 'Erreur', 'trx')).rejects.toMatchObject({
      status: 409,
      message: "Cette écriture a déjà été contre-passée (écriture #11).",
    });
    expect(cashModel.append).not.toHaveBeenCalled();
  });
});
