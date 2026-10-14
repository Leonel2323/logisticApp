const { create, reverse, list } = require('../cashTransactionValidation');
const { joiPrefs, formatJoiError } = require('../joiMessages');

function check(schema, payload) {
  const { error, value } = schema.validate(payload, { ...joiPrefs, abortEarly: false, stripUnknown: true });
  return { value, error: error ? formatJoiError(error) : null };
}

const VALID = { transaction_type: 'OUT', amount: 15000.5, transaction_date: '2026-10-09', description: 'Carburant groupe électrogène' };

describe('écriture de caisse', () => {
  beforeAll(() => {
    jest.useFakeTimers({ now: new Date('2026-10-10T12:00:00Z') });
  });
  afterAll(() => {
    jest.useRealTimers();
  });

  it('accepts a valid entry', () => {
    expect(check(create, VALID)).toEqual({ error: null, value: VALID });
  });

  it('never accepts the balance, the author or a reversal link from the client', () => {
    const { value } = check(create, { ...VALID, balance_after: 999, created_by: 1, reversal_of: 3, reversal_reason: 'x' });
    expect(value).toEqual(VALID);
  });

  it('requires the type, a positive amount and the date', () => {
    expect(check(create, {}).error).toBe(
      "Le type d'opération est requis. Le montant est requis. La date de l'opération est requise."
    );
    expect(check(create, { ...VALID, transaction_type: 'TRANSFERT' }).error).toBe("Le type d'opération doit être IN (entrée) ou OUT (sortie).");
    expect(check(create, { ...VALID, amount: 0 }).error).toBe('Le montant doit être positif.');
    expect(check(create, { ...VALID, amount: -5 }).error).toBe('Le montant doit être positif.');
  });

  it('refuses more than two decimals (the ledger is kept in centimes)', () => {
    expect(check(create, { ...VALID, amount: 10.005 }).error).toBe('Le montant ne peut pas avoir plus de 2 décimales.');
  });

  it('refuses an amount beyond the column capacity', () => {
    expect(check(create, { ...VALID, amount: 10_000_000_000_000 }).error).toBe('Le montant ne doit pas dépasser 9999999999999.99.');
  });

  it('refuses an impossible date and a date in the future (Douala time)', () => {
    expect(check(create, { ...VALID, transaction_date: '2026-02-30' }).error).toBe(
      "La date de l'opération doit être une date au format AAAA-MM-JJ."
    );
    expect(check(create, { ...VALID, transaction_date: '2026-10-11' }).error).toBe("La date de l'opération ne peut pas être dans le futur.");
    expect(check(create, { ...VALID, transaction_date: '2026-10-10' }).error).toBeNull();
  });
});

describe('contre-écriture', () => {
  it('requires a reason of at least 3 characters', () => {
    expect(check(reverse, { reason: 'Montant saisi deux fois' }).error).toBeNull();
    expect(check(reverse, {}).error).toBe('Le motif de la contre-écriture est requis.');
    expect(check(reverse, { reason: ' a ' }).error).toBe('Le motif de la contre-écriture doit contenir au moins 3 caractères.');
  });
});

describe('liste', () => {
  it('filters by type and period, with the default pagination', () => {
    expect(check(list, { transaction_type: 'IN', from: '2026-10-01', to: '2026-10-10' }).value).toEqual({
      transaction_type: 'IN',
      from: '2026-10-01',
      to: '2026-10-10',
      page: 1,
      limit: 50,
    });
  });
});
