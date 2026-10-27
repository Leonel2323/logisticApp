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
  DRIVER_STATUS_REASONS,
  AUTO_STATUS_REASON,
  REASONS_REQUIRING_NOTE,
  STATUS_NOTE_MAX,
  VEHICLE_PERMIT_CATEGORIES,
  effectiveStatus,
  permitFitsVehicle,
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

describe('status reasons', () => {
  const reasonsMigration = fs.readFileSync(path.join(__dirname, '../../db/migrations/20261029000001_driver_status_reasons.js'), 'utf8');

  it('lists the reasons a manager can choose, never the automatic one', () => {
    expect(DRIVER_STATUS_REASONS).toEqual(['conge', 'suspension', 'mise_a_pied', 'indisponibilite', 'accident', 'autre']);
    expect(Object.isFrozen(DRIVER_STATUS_REASONS)).toBe(true);
    expect(DRIVER_STATUS_REASONS).not.toContain(AUTO_STATUS_REASON);
    expect(AUTO_STATUS_REASON).toBe('permis_expire');
    expect(REASONS_REQUIRING_NOTE).toEqual(['autre']);
  });

  it('matches the CHECK constraint in the database', () => {
    const reasons = reasonsMigration.match(/drivers_status_reason_check\s+CHECK \(status_reason IS NULL OR status_reason IN \(([^)]+)\)/)[1];
    expect(quoted(reasons)).toEqual([...DRIVER_STATUS_REASONS]);
    expect(reasonsMigration).toContain(`status_note varchar(${STATUS_NOTE_MAX})`);
  });
});

describe('effectiveStatus', () => {
  const TODAY = '2026-10-14';
  const driver = (overrides) => ({ status: 'actif', status_reason: null, permit_expiry: '2027-06-30', ...overrides });

  it('keeps an active driver whose permit is valid, even on its last day', () => {
    expect(effectiveStatus(driver(), TODAY)).toEqual({ status: 'actif', status_reason: null, status_auto: false });
    expect(effectiveStatus(driver({ permit_expiry: TODAY }), TODAY)).toMatchObject({ status: 'actif' });
    expect(effectiveStatus(driver({ permit_expiry: null }), TODAY)).toMatchObject({ status: 'actif' });
  });

  it('puts a driver out of service automatically the day after the permit expires', () => {
    expect(effectiveStatus(driver({ permit_expiry: '2026-10-13' }), TODAY)).toEqual({
      status: 'inactif',
      status_reason: 'permis_expire',
      status_auto: true,
    });
  });

  it('keeps the reason chosen by a manager, even when the permit has expired too', () => {
    expect(effectiveStatus(driver({ status: 'inactif', status_reason: 'conge' }), TODAY)).toEqual({ status: 'inactif', status_reason: 'conge', status_auto: false });
    expect(effectiveStatus(driver({ status: 'inactif', status_reason: 'accident', permit_expiry: '2026-01-01' }), TODAY)).toMatchObject({
      status_reason: 'accident',
      status_auto: false,
    });
  });
});

describe('permitFitsVehicle', () => {
  it('requires category C or above (C, D, E) for a rigid truck', () => {
    expect(VEHICLE_PERMIT_CATEGORIES.PORTEUR).toEqual(['C', 'D', 'E']);
    ['C', 'D', 'E'].forEach((category) => expect(permitFitsVehicle(category, 'PORTEUR')).toBe(true));
    ['A', 'B', null, undefined].forEach((category) => expect(permitFitsVehicle(category, 'PORTEUR')).toBe(false));
  });

  it('requires category E for a tractor and semi-trailer', () => {
    expect(VEHICLE_PERMIT_CATEGORIES.TRACTEUR_SEMI).toEqual(['E']);
    expect(permitFitsVehicle('E', 'TRACTEUR_SEMI')).toBe(true);
    ['B', 'C', 'D', null].forEach((category) => expect(permitFitsVehicle(category, 'TRACTEUR_SEMI')).toBe(false));
  });

  it('sets no requirement for a type that is not driven (legacy trailer) or unknown', () => {
    expect(permitFitsVehicle('B', 'REMORQUE')).toBe(true);
    expect(permitFitsVehicle('B', undefined)).toBe(true);
  });

  it('covers every vehicle type that can be driven, with known categories', () => {
    const { VEHICLE_TYPES } = jest.requireActual('../vehicles');
    expect(Object.keys(VEHICLE_PERMIT_CATEGORIES).sort()).toEqual([...VEHICLE_TYPES].sort());
    Object.values(VEHICLE_PERMIT_CATEGORIES).forEach((categories) => categories.forEach((category) => expect(PERMIT_CATEGORIES).toContain(category)));
  });
});
