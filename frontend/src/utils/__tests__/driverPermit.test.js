import { describe, expect, it } from 'vitest';
import { permitBadge, permitValidity } from '../driverPermit';

const TODAY = '2026-10-14';

describe('permitValidity', () => {
  it('says nothing without an expiry date', () => {
    expect(permitValidity(null, TODAY)).toBeNull();
  });

  it('flags an expired permit', () => {
    expect(permitValidity('2026-10-13', TODAY)).toEqual({ state: 'expired', label: 'Expiré depuis le 13/10/2026' });
  });

  it('warns 30 days before the expiry, the last day included', () => {
    expect(permitValidity('2026-10-14', TODAY)).toEqual({ state: 'soon', label: "Expire aujourd'hui" });
    expect(permitValidity('2026-10-15', TODAY)).toEqual({ state: 'soon', label: 'Expire le 15/10/2026 (dans 1 jour)' });
    expect(permitValidity('2026-11-13', TODAY)).toEqual({ state: 'soon', label: 'Expire le 13/11/2026 (dans 30 jours)' });
  });

  it('shows a valid permit with its end date', () => {
    expect(permitValidity('2026-11-14', TODAY)).toEqual({ state: 'valid', label: "Valide jusqu'au 14/11/2026" });
  });

  it('counts whole days across a month and a year change', () => {
    expect(permitValidity('2027-01-02', '2026-12-31')).toEqual({ state: 'soon', label: 'Expire le 02/01/2027 (dans 2 jours)' });
  });
});

describe('permitBadge', () => {
  it('has no badge value without an expiry date', () => {
    expect(permitBadge(null, TODAY)).toEqual({ state: 'none', label: 'Non renseigné', days: null });
  });

  it('is red once expired, from the day after', () => {
    expect(permitBadge('2026-10-13', TODAY)).toEqual({ state: 'expired', label: 'Expiré', days: -1 });
  });

  it('is orange up to 30 days ahead, today included', () => {
    expect(permitBadge('2026-10-14', TODAY)).toEqual({ state: 'soon', label: "Expire aujourd'hui", days: 0 });
    expect(permitBadge('2026-10-15', TODAY)).toEqual({ state: 'soon', label: 'Dans 1 j', days: 1 });
    expect(permitBadge('2026-11-13', TODAY)).toEqual({ state: 'soon', label: 'Dans 30 j', days: 30 });
  });

  it('is green beyond 30 days', () => {
    expect(permitBadge('2026-11-14', TODAY)).toEqual({ state: 'valid', label: 'Valide', days: 31 });
  });

  it('ignores a time part of the date', () => {
    expect(permitBadge('2026-11-14T00:00:00.000Z', TODAY).state).toBe('valid');
  });
});
