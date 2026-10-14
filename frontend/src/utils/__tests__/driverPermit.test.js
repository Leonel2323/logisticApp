import { describe, expect, it } from 'vitest';
import { permitValidity } from '../driverPermit';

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
