import { describe, expect, it } from 'vitest';
import { currentLocale, formatAmount, formatLongDate, formatNumber } from '../format';
import { setLanguage } from '../index';

// Les séparateurs d’Intl en français sont des espaces insécables (fines) : le motif \s les couvre,
// on compare donc avec des espaces simples.
const plain = (text) => text.replace(/\s/g, ' ');

describe('formats follow the language', () => {
  it('uses French conventions by default', () => {
    expect(currentLocale()).toBe('fr-FR');
    expect(plain(formatNumber(1250000))).toBe('1 250 000');
    expect(plain(formatNumber(1234.5))).toBe('1 234,5');
  });

  it('uses British conventions in English (Cameroon)', async () => {
    await setLanguage('en');

    expect(currentLocale()).toBe('en-GB');
    expect(formatNumber(1250000)).toBe('1,250,000');
    expect(formatNumber(1234.5)).toBe('1,234.5');
  });

  it('follows a language change made after the first render', async () => {
    const french = plain(formatNumber(1000));
    await setLanguage('en');
    expect(formatNumber(1000)).toBe('1,000');
    await setLanguage('fr');
    expect(plain(formatNumber(1000))).toBe(french);
  });

  it('shows a dash for what is not a number, never NaN', () => {
    [null, undefined, '', 'abc', NaN].forEach((value) => expect(formatNumber(value)).toBe('—'));
    expect(formatNumber(0)).toBe('0');
  });
});

describe('formatAmount (francs CFA)', () => {
  it('writes the currency, without decimals for round amounts', () => {
    expect(plain(formatAmount(1250000))).toBe('1 250 000 FCFA');
    expect(plain(formatAmount('215800'))).toBe('215 800 FCFA');
    expect(plain(formatAmount(0))).toBe('0 FCFA');
  });

  it('keeps the cents when there are some, at most two', () => {
    expect(plain(formatAmount(1250000.5))).toBe('1 250 000,5 FCFA');
    expect(plain(formatAmount(829.119))).toBe('829,12 FCFA');
  });

  it('follows the language in English', async () => {
    await setLanguage('en');
    expect(plain(formatAmount(1250000))).toMatch(/^FCFA ?1,250,000$/);
    expect(formatAmount(null)).toBe('—');
  });
});

describe('formatLongDate', () => {
  it('writes a day in full, in French then in English', async () => {
    expect(formatLongDate('2026-10-19')).toBe('19 octobre 2026');
    await setLanguage('en');
    expect(formatLongDate('2026-10-19')).toBe('19 October 2026');
  });

  it('never shifts a day by the time zone of the browser (first and last days of a month)', () => {
    expect(formatLongDate('2026-03-01')).toBe('1 mars 2026');
    expect(formatLongDate('2026-12-31')).toBe('31 décembre 2026');
  });

  it('reads an instant at Douala time (UTC+1)', () => {
    // 23 h 30 UTC le 19 = 00 h 30 le 20 à Douala.
    expect(formatLongDate('2026-10-19T23:30:00.000Z')).toBe('20 octobre 2026');
    expect(formatLongDate(new Date('2026-10-19T10:00:00.000Z'))).toBe('19 octobre 2026');
  });

  it('shows a dash for nothing or for an invalid date', () => {
    [null, undefined, '', 'pas une date', '2026-13-45T99'].forEach((value) => expect(formatLongDate(value)).toBe('—'));
  });
});
