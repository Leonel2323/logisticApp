import { describe, expect, it } from 'vitest';
import {
  AMOUNT_MAX,
  FILE_STATUSES,
  PAID_FROM,
  formatAmount,
  idsFromText,
  idsToText,
  isJustified,
  lineVariance,
  parseAmount,
} from '../billing';

// Espaces insécables de fr-FR (milliers U+202F, unité U+00A0) remplacées par des espaces simples.
const plain = (text) => text?.replace(/[\u00a0\u202f]/g, ' ');

describe('billing file constants', () => {
  it('match the server (constants/billing.js)', () => {
    expect(FILE_STATUSES).toEqual(['ouvert', 'facture', 'annule']);
    expect(PAID_FROM).toEqual(['caisse', 'banque']);
    expect(AMOUNT_MAX).toBe(1_000_000_000_000);
  });
});

describe('formatAmount', () => {
  it('writes whole FCFA with French thousands, the unit kept with the number', () => {
    expect(plain(formatAmount(12817093))).toBe('12 817 093 FCFA');
    expect(formatAmount(0)).toMatch(/^0\u00a0FCFA$/);
    expect(plain(formatAmount(-10000))).toBe('-10 000 FCFA');
  });

  it('returns null for an unknown amount', () => {
    expect(formatAmount(null)).toBeNull();
    expect(formatAmount(undefined)).toBeNull();
  });
});

describe('parseAmount', () => {
  it('reads whole francs, thousands spaces accepted, up to 1 000 billion', () => {
    expect(parseAmount('9 880 593')).toBe(9880593);
    expect(parseAmount('9\u202f880\u202f593')).toBe(9880593);
    expect(parseAmount('1000000000000')).toBe(1_000_000_000_000);
  });

  it('refuses decimals, negatives, text and amounts above the bound', () => {
    expect(parseAmount('12,5')).toBeNull();
    expect(parseAmount('-3')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('1000000000001')).toBeNull();
  });
});

describe('isJustified (same rule as the server)', () => {
  it('always counts a service', () => {
    expect(isJustified({ nature: 'prestation', actual_amount: 1 })).toBe(true);
  });

  it('counts a disbursement only with its real amount and receipt', () => {
    expect(isJustified({ nature: 'debours', actual_amount: 1, receipt_type: 'recu_douane', receipt_ref: 'Q1' })).toBe(true);
    expect(isJustified({ nature: 'debours', actual_amount: 1, receipt_type: null, receipt_ref: null })).toBe(false);
    expect(isJustified({ nature: 'caution', actual_amount: null, receipt_type: 'recu_armateur', receipt_ref: 'R' })).toBe(false);
  });
});

describe('lineVariance', () => {
  it('is real − estimated on a justified line with an estimate', () => {
    expect(lineVariance({ nature: 'prestation', actual_amount: 100000, estimated_amount: 90000 })).toBe(10000);
    expect(lineVariance({ nature: 'debours', actual_amount: 5000, estimated_amount: 6000, receipt_type: 'recu_douane', receipt_ref: 'Q' })).toBe(
      -1000
    );
  });

  it('is unknown without an estimate or before the receipt', () => {
    expect(lineVariance({ nature: 'prestation', actual_amount: 100000, estimated_amount: null })).toBeNull();
    expect(lineVariance({ nature: 'debours', actual_amount: 5000, estimated_amount: 6000, receipt_ref: null })).toBeNull();
  });
});

describe('idsToText / idsFromText (containers kept in a draft as text)', () => {
  it('round-trips a list of identifiers', () => {
    expect(idsToText([5, 12])).toBe('5,12');
    expect(idsFromText('5,12')).toEqual([5, 12]);
  });

  it('ignores empty, invalid and repeated values', () => {
    expect(idsFromText('')).toEqual([]);
    expect(idsFromText(null)).toEqual([]);
    expect(idsFromText('5, x, 5, -2, 7')).toEqual([5, 7]);
  });
});
