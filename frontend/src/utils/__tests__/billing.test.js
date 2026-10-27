import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_PREFIX,
  NATURES,
  RECEIPT_TYPES,
  THIRD_PARTY_KINDS,
  accountsForNature,
  bpToPercent,
  effectiveRate,
  isValidNiu,
  normalizeNiu,
  parsePercentToBp,
  parseWholeNumber,
} from '../billing';

describe('billing constants (same values as the server)', () => {
  it('knows the three natures and the account class of each', () => {
    expect(NATURES).toEqual(['prestation', 'debours', 'caution']);
    expect(ACCOUNT_PREFIX).toEqual({ prestation: '70', debours: '47', caution: '275' });
  });

  it('knows the receipt types and the third-party kinds', () => {
    expect(RECEIPT_TYPES).toEqual([
      'quittance_tresor',
      'recu_douane',
      'recu_port',
      'recu_terminal',
      'recu_armateur',
      'facture_tiers',
      'releve_bancaire',
    ]);
    expect(THIRD_PARTY_KINDS).toEqual(['armateur', 'port', 'terminal', 'douane', 'tresor', 'banque', 'transporteur', 'autre']);
  });
});

describe('accountsForNature', () => {
  const accounts = [
    { account_number: '706', name: 'Services vendus' },
    { account_number: '4711', name: 'Débours' },
    { account_number: '275', name: 'Cautions' },
    { account_number: '701', name: 'Ventes' },
    { account_number: '411', name: 'Clients' },
  ];

  it('keeps only the accounts of the class expected by the nature, sorted', () => {
    expect(accountsForNature(accounts, 'prestation').map((a) => a.account_number)).toEqual(['701', '706']);
    expect(accountsForNature(accounts, 'debours').map((a) => a.account_number)).toEqual(['4711']);
    expect(accountsForNature(accounts, 'caution').map((a) => a.account_number)).toEqual(['275']);
    expect(accountsForNature(undefined, 'caution')).toEqual([]);
  });
});

describe('NIU', () => {
  it('normalises spaces and case, and checks 14 letters and digits', () => {
    expect(normalizeNiu(' m0123 4567 8901a ')).toBe('M012345678901A');
    expect(isValidNiu('m0123 4567 8901a')).toBe(true);
    expect(isValidNiu('M0123')).toBe(false);
    expect(isValidNiu('M01234567890-A')).toBe(false);
  });
});

describe('VAT rates', () => {
  it('converts basis points to percent and back, French or English decimals', () => {
    expect(bpToPercent(1750)).toBe(17.5);
    expect(parsePercentToBp('17,5')).toBe(1750);
    expect(parsePercentToBp(' 17.5 ')).toBe(1750);
    expect(parsePercentToBp('19,25')).toBe(1925);
    expect(parsePercentToBp('0')).toBe(0);
    expect(parsePercentToBp('100')).toBe(10000);
  });

  it('refuses more than two decimals, negatives, values above 100 % and text', () => {
    ['17,555', '-1', '100,01', 'abc', '', '1e2'].forEach((value) => expect(parsePercentToBp(value)).toBeNull());
  });

  it('computes the applied rate: 17.5 % + 10 % of additional cents = 19.25 %', () => {
    expect(effectiveRate({ base_rate_bp: 1750, additional_pct: 10 })).toBe(19.25);
    expect(effectiveRate({ base_rate_bp: 1800, additional_pct: 10 })).toBe(19.8);
  });
});

describe('parseWholeNumber', () => {
  it('reads a whole number within bounds, ignoring spaces used as thousands separators', () => {
    expect(parseWholeNumber('30', { min: 1, max: 365 })).toBe(30);
    expect(parseWholeNumber('1 250 000', { min: 0 })).toBe(1250000);
    // Espaces insécables des milliers en français (copier-coller d'un montant affiché).
    expect(parseWholeNumber(`1${String.fromCharCode(0x202f)}250${String.fromCharCode(0xa0)}000`, { min: 0 })).toBe(1250000);
    expect(parseWholeNumber('0', { min: 1, max: 365 })).toBeNull();
    expect(parseWholeNumber('12,5', { min: 0 })).toBeNull();
    expect(parseWholeNumber('', { min: 0 })).toBeNull();
  });
});
