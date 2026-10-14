const fs = require('fs');
const path = require('path');
const {
  DRIVER_STATUSES,
  DEFAULT_DRIVER_STATUS,
  PERMIT_CATEGORIES,
  PERMIT_NUMBER_PATTERN,
  EXPIRY_WARNING_DAYS,
  EXPIRY_MAX_YEARS,
  doualaToday,
  addDays,
  daysBetween,
  isRealDate,
  permitStatus,
} = require('../drivers');

const migration = fs.readFileSync(path.join(__dirname, '../../db/migrations/20261018000001_drivers_premium.js'), 'utf8');
const quoted = (text) => text.match(/'([^']+)'/g).map((value) => value.slice(1, -1));

describe('driver constants', () => {
  it('cannot be modified at runtime', () => {
    expect(Object.isFrozen(DRIVER_STATUSES)).toBe(true);
    expect(Object.isFrozen(PERMIT_CATEGORIES)).toBe(true);
  });

  it('defaults to an allowed status', () => {
    expect(DRIVER_STATUSES).toEqual(['actif', 'inactif']);
    expect(DEFAULT_DRIVER_STATUS).toBe('actif');
  });

  it('matches the CHECK constraints in the database', () => {
    const categories = migration.match(/drivers_permit_category_check\s+CHECK \(permit_category IS NULL OR permit_category IN \(([^)]+)\)/)[1];
    const statuses = migration.match(/drivers_status_check\s+CHECK \(status IN \(([^)]+)\)/)[1];
    expect(quoted(categories)).toEqual([...PERMIT_CATEGORIES]);
    expect(quoted(statuses)).toEqual([...DRIVER_STATUSES]);
    expect(migration).toContain(`const PERMIT_FORMAT = '${PERMIT_NUMBER_PATTERN.source}';`);
  });

  it('warns 30 days before a permit expires', () => {
    expect(EXPIRY_WARNING_DAYS).toBe(30);
    expect(EXPIRY_MAX_YEARS).toBeGreaterThan(10);
  });
});

describe('PERMIT_NUMBER_PATTERN', () => {
  it.each(['CM-PL-000001', 'ABC123', 'AB/12-34'])('accepts %s', (value) => {
    expect(PERMIT_NUMBER_PATTERN.test(value)).toBe(true);
  });

  it.each(['AB', 'cm-pl-1', '-ABC', 'AB CD', 'AB_CD', 'A'.repeat(51)])('rejects %s', (value) => {
    expect(PERMIT_NUMBER_PATTERN.test(value)).toBe(false);
  });
});

describe('doualaToday', () => {
  it('uses the Douala calendar day (UTC+1), not the server one', () => {
    expect(doualaToday(new Date('2026-10-14T12:00:00Z'))).toBe('2026-10-14');
    // 23 h 30 UTC : il est déjà 0 h 30 le lendemain à Douala.
    expect(doualaToday(new Date('2026-10-14T23:30:00Z'))).toBe('2026-10-15');
    expect(doualaToday(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
  });
});

describe('addDays / daysBetween', () => {
  it('adds calendar days across months and years', () => {
    expect(addDays('2026-10-14', 30)).toBe('2026-11-13');
    expect(addDays('2026-12-20', 30)).toBe('2027-01-19');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-10-14', 0)).toBe('2026-10-14');
  });

  it('counts the days between two dates', () => {
    expect(daysBetween('2026-10-14', '2026-11-13')).toBe(30);
    expect(daysBetween('2026-10-14', '2026-10-13')).toBe(-1);
    expect(daysBetween('2026-10-14', '2026-10-14')).toBe(0);
  });
});

describe('isRealDate', () => {
  it.each(['2027-02-28', '2028-02-29'])('accepts %s', (value) => {
    expect(isRealDate(value)).toBe(true);
  });

  it.each(['2027-02-29', '2027-13-01', '2027-00-10', '2027-1-1', '27-01-01', '2027-01-01T00:00:00Z', '', null, undefined, 20270101])(
    'rejects %s',
    (value) => {
      expect(isRealDate(value)).toBe(false);
    }
  );
});

describe('permitStatus', () => {
  const TODAY = '2026-10-14';

  it('has no status without an expiry date', () => {
    expect(permitStatus(null, TODAY)).toEqual({ permit_status: 'none', permit_days_left: null });
    expect(permitStatus(undefined, TODAY)).toEqual({ permit_status: 'none', permit_days_left: null });
  });

  it('is expired the day after the expiry date', () => {
    expect(permitStatus('2026-10-13', TODAY)).toEqual({ permit_status: 'expired', permit_days_left: -1 });
    expect(permitStatus('2025-10-14', TODAY)).toEqual({ permit_status: 'expired', permit_days_left: -365 });
  });

  it('is still usable on the expiry day (expiring, 0 days left)', () => {
    expect(permitStatus('2026-10-14', TODAY)).toEqual({ permit_status: 'expiring', permit_days_left: 0 });
  });

  it('is expiring up to 30 days ahead, valid beyond', () => {
    expect(permitStatus('2026-11-13', TODAY)).toEqual({ permit_status: 'expiring', permit_days_left: 30 });
    expect(permitStatus('2026-11-14', TODAY)).toEqual({ permit_status: 'valid', permit_days_left: 31 });
  });
});
