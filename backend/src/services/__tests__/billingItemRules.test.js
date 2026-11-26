const { assertCoherent, assertUnlockedChange } = require('../billingItemRules');

const account = (number) => ({ account_number: number });

describe('assertCoherent — the account and the receipts follow the nature', () => {
  it('accepts a service on 70x without receipt types', () => {
    expect(() => assertCoherent({ nature: 'prestation', allowed_receipt_types: [] }, account('706'))).not.toThrow();
  });

  it('accepts a débours on 47x and a caution on 275 with receipt types', () => {
    expect(() => assertCoherent({ nature: 'debours', allowed_receipt_types: ['recu_port'] }, account('4711'))).not.toThrow();
    expect(() => assertCoherent({ nature: 'caution', allowed_receipt_types: ['recu_armateur'] }, account('275'))).not.toThrow();
  });

  it('refuses an account that does not exist in the chart of accounts', () => {
    expect(() => assertCoherent({ nature: 'debours', allowed_receipt_types: ['recu_port'] }, undefined)).toThrow(
      expect.objectContaining({ status: 400, message: "Ce compte n'existe pas dans le plan comptable." })
    );
  });

  it('refuses an account of another class, and says which one is expected', () => {
    expect(() => assertCoherent({ nature: 'debours', allowed_receipt_types: ['recu_port'] }, account('706'))).toThrow(
      'Un débours se rattache à un compte 47 (débours pour le compte des clients).'
    );
    expect(() => assertCoherent({ nature: 'prestation', allowed_receipt_types: [] }, account('4711'))).toThrow(
      'Une prestation se rattache à un compte 70 (chiffre d’affaires).'
    );
    expect(() => assertCoherent({ nature: 'caution', allowed_receipt_types: ['recu_armateur'] }, account('4711'))).toThrow(
      'Une caution se rattache au compte 275 (dépôts et cautionnements versés).'
    );
  });

  it('requires receipt types for a débours or a caution, and none for a service', () => {
    expect(() => assertCoherent({ nature: 'debours', allowed_receipt_types: [] }, account('4711'))).toThrow(
      'Un débours ou une caution doit accepter au moins un type de pièce justificative.'
    );
    expect(() => assertCoherent({ nature: 'prestation', allowed_receipt_types: ['facture_tiers'] }, account('706'))).toThrow(
      'Une prestation n’a pas de pièce de tiers : c’est FORTRANS qui la facture.'
    );
  });
});

describe('assertUnlockedChange — a used item keeps its nature, account, code and receipts', () => {
  const locked = {
    code: 'REDEVANCE_PAK',
    nature: 'debours',
    account_number: '4711',
    allowed_receipt_types: ['recu_port'],
    locked_at: '2026-11-10T08:00:00Z',
  };

  it('lets the label, price and active flag change on a used item', () => {
    expect(() => assertUnlockedChange(locked, { label: 'Redevance portuaire PAK', default_price: 1000, active: false })).not.toThrow();
  });

  it('accepts the same values sent again (partial forms)', () => {
    expect(() => assertUnlockedChange(locked, { nature: 'debours', allowed_receipt_types: ['recu_port'] })).not.toThrow();
  });

  it('refuses any change of code, nature, account or receipts once used', () => {
    ['code', 'nature', 'account_number'].forEach((field) => {
      expect(() => assertUnlockedChange(locked, { [field]: 'AUTRE' })).toThrow(
        expect.objectContaining({ status: 409 })
      );
    });
    expect(() => assertUnlockedChange(locked, { allowed_receipt_types: ['recu_port', 'facture_tiers'] })).toThrow(
      'Libellé déjà utilisé : son code, sa nature, son compte et ses pièces ne changent plus.'
    );
  });

  it('lets anything change while the item has never been used', () => {
    expect(() => assertUnlockedChange({ ...locked, locked_at: null }, { nature: 'prestation' })).not.toThrow();
  });
});
