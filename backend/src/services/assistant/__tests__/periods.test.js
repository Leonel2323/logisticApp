const { PERIODS, resolvePeriod } = require('../periods');

// Vendredi 31 octobre 2026.
const TODAY = '2026-10-31';

describe('resolvePeriod', () => {
  it.each([
    ['aujourd_hui', '2026-10-31', '2026-10-31'],
    ['hier', '2026-10-30', '2026-10-30'],
    ['7_derniers_jours', '2026-10-25', '2026-10-31'],
    ['30_derniers_jours', '2026-10-02', '2026-10-31'],
    ['semaine_courante', '2026-10-26', '2026-10-31'],
    ['semaine_precedente', '2026-10-19', '2026-10-25'],
    ['mois_courant', '2026-10-01', '2026-10-31'],
    ['mois_precedent', '2026-09-01', '2026-09-30'],
    ['trimestre_courant', '2026-10-01', '2026-10-31'],
    ['trimestre_precedent', '2026-07-01', '2026-09-30'],
    ['annee_courante', '2026-01-01', '2026-10-31'],
  ])('%s → %s … %s (Douala)', (periode, from, to) => {
    expect(resolvePeriod({ periode }, TODAY)).toEqual({ date_from: from, date_to: to });
  });

  it('handles January for « previous month » and Sunday for « current week »', () => {
    expect(resolvePeriod({ periode: 'mois_precedent' }, '2026-01-15')).toEqual({ date_from: '2025-12-01', date_to: '2025-12-31' });
    expect(resolvePeriod({ periode: 'semaine_courante' }, '2026-11-01')).toEqual({ date_from: '2026-10-26', date_to: '2026-11-01' });
  });

  it('passes explicit days through (the route still judges order and length)', () => {
    expect(resolvePeriod({ date_debut: '2026-09-01', date_fin: '2026-09-15' }, TODAY)).toEqual({ date_from: '2026-09-01', date_to: '2026-09-15' });
  });

  it('defaults to the screen default (30 last days) when nothing is given', () => {
    expect(resolvePeriod({}, TODAY)).toEqual({});
  });

  it('lists every preset once', () => {
    expect(new Set(PERIODS).size).toBe(PERIODS.length);
  });
});
