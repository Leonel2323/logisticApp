const fs = require('fs');
const path = require('path');
const {
  VEHICLE_TYPES,
  VEHICLE_STATUSES,
  DEFAULT_VEHICLE_STATUS,
  VEHICLE_YEAR_MIN,
  maxVehicleYear,
} = require('../vehicles');

const readMigration = (file) => fs.readFileSync(path.join(__dirname, '../../db/migrations', file), 'utf8');
const quoted = (text) => text.match(/'([^']+)'/g).map((value) => value.slice(1, -1));

describe('vehicle constants', () => {
  it('cannot be modified at runtime', () => {
    expect(Object.isFrozen(VEHICLE_TYPES)).toBe(true);
    expect(Object.isFrozen(VEHICLE_STATUSES)).toBe(true);
  });

  it('defaults to an allowed status', () => {
    expect(VEHICLE_STATUSES).toContain(DEFAULT_VEHICLE_STATUS);
    expect(DEFAULT_VEHICLE_STATUS).toBe('disponible');
  });

  it('matches the CHECK constraints in the database', () => {
    const checks = readMigration('20260110000015_add_checks_updated_at_fk_actions.js');
    const typeCheck = checks.match(/vehicles_type_check\s+CHECK \(type IN \(([^)]+)\)/)[1];
    const statusCheck = checks.match(/vehicles_status_check\s+CHECK \(status IS NULL OR status IN \(([^)]+)\)/)[1];

    expect(quoted(typeCheck)).toEqual([...VEHICLE_TYPES]);
    expect(quoted(statusCheck)).toEqual([...VEHICLE_STATUSES]);
  });

  it('uses the same lowest year as the database', () => {
    const migration = readMigration('20261017000001_vehicles_details_soft_delete.js');
    expect(migration).toContain(`const YEAR_MIN = ${VEHICLE_YEAR_MIN};`);
  });

  it('accepts next year models at most', () => {
    expect(maxVehicleYear(new Date('2026-10-14T12:00:00Z'))).toBe(2027);
    // 31 décembre 23 h 30 à Douala (UTC+1) : on est déjà le 1er janvier.
    expect(maxVehicleYear(new Date('2026-12-31T23:30:00Z'))).toBe(2028);
  });
});
