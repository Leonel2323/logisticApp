import { describe, expect, it } from 'vitest';
import { compare, createFreshness, periodSearch, readPeriod, shiftDay } from '../dashboard';

const TODAY = '2026-10-24';
const params = (query) => new URLSearchParams(query);

describe('readPeriod', () => {
  it('defaults to the last 30 days, today included', () => {
    expect(readPeriod(params(''), TODAY)).toEqual({ preset: '30', date_from: '2026-09-25', date_to: TODAY, days: 30 });
  });

  it.each([
    ['7', '2026-10-18', 7],
    ['90', '2026-07-27', 90],
    ['365', '2025-10-25', 365],
  ])('preset %s', (preset, from, days) => {
    expect(readPeriod(params(`periode=${preset}`), TODAY)).toEqual({ preset, date_from: from, date_to: TODAY, days });
  });

  it('keeps a valid custom period', () => {
    expect(readPeriod(params('periode=perso&du=2026-10-01&au=2026-10-07'), TODAY)).toEqual({
      preset: 'perso',
      date_from: '2026-10-01',
      date_to: '2026-10-07',
      days: 7,
    });
  });

  it.each([
    'periode=12',
    'periode=perso',
    'periode=perso&du=2026-10-08&au=2026-10-01',
    'periode=perso&du=2026-02-30&au=2026-03-01',
    'periode=perso&du=hier&au=2026-03-01',
    'periode=perso&du=2024-01-01&au=2026-01-01',
  ])('falls back to 30 days for a hand-edited URL that the server would refuse (%s)', (query) => {
    expect(readPeriod(params(query), TODAY)).toMatchObject({ preset: '30', date_from: '2026-09-25', date_to: TODAY });
  });
});

describe('periodSearch', () => {
  it('writes the default period as a clean URL, other presets and custom dates explicitly', () => {
    expect(periodSearch('30')).toEqual({});
    expect(periodSearch('90')).toEqual({ periode: '90' });
    expect(periodSearch('perso', { du: '2026-10-01', au: '2026-10-07' })).toEqual({ periode: 'perso', du: '2026-10-01', au: '2026-10-07' });
  });
});

describe('shiftDay', () => {
  it('moves across months and years without time-zone drift', () => {
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDay('2025-12-31', 1)).toBe('2026-01-01');
  });
});

describe('compare', () => {
  it('gives the signed change in percent against the previous period', () => {
    expect(compare({ current: 15, previous: 10 })).toEqual({ direction: 'up', difference: 5, percent: 50 });
    expect(compare({ current: 12, previous: 15 })).toEqual({ direction: 'down', difference: -3, percent: -20 });
    expect(compare({ current: 4, previous: 4 })).toEqual({ direction: 'flat', difference: 0, percent: 0 });
  });

  it('never invents a percentage when the previous period is empty', () => {
    expect(compare({ current: 3, previous: 0 })).toEqual({ direction: 'new', difference: 3, percent: null });
    expect(compare({ current: 0, previous: 0 })).toEqual({ direction: 'flat', difference: 0, percent: null });
  });

  it('gives nothing without data', () => {
    expect(compare(null)).toBeNull();
    expect(compare({ current: 3 })).toBeNull();
  });
});

describe('createFreshness', () => {
  it('asks for a fresh computation only after a write made since the last request of the same block', () => {
    const freshness = createFreshness();
    expect(freshness.take('overview')).toBe(false);

    // Écriture juste après la lecture (même milliseconde possible) : jamais perdue.
    freshness.noteWrite();
    expect(freshness.take('overview')).toBe(true);
    expect(freshness.take('alerts')).toBe(true);
    expect(freshness.take('overview')).toBe(false);
  });

  it('a forced refresh is always fresh', () => {
    const freshness = createFreshness();
    expect(freshness.take('overview', { force: true })).toBe(true);
  });
});
