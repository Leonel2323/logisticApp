const fs = require('fs');
const path = require('path');
const {
  FUEL_MAX_LITERS,
  ANOMALY_CODES,
  CONSUMPTION_ANOMALY_RATIO,
  PRICE_ANOMALY_RATIO,
  ANOMALY_MIN_SAMPLES,
} = require('../fuel');

const readMigration = (file) => fs.readFileSync(path.join(__dirname, '../../db/migrations', file), 'utf8');

describe('fuel constants', () => {
  it('cannot be modified at runtime', () => {
    expect(Object.isFrozen(ANOMALY_CODES)).toBe(true);
  });

  it('uses the same maximum quantity as the database', () => {
    const migration = readMigration('20261019000001_fuel_transactions_premium.js');
    expect(migration).toContain(`const MAX_LITERS = ${FUEL_MAX_LITERS};`);
  });

  it('keeps the thresholds of the business rules', () => {
    expect(CONSUMPTION_ANOMALY_RATIO).toBe(2);
    expect(PRICE_ANOMALY_RATIO).toBe(1.5);
    expect(ANOMALY_MIN_SAMPLES).toBeGreaterThanOrEqual(1);
  });
});
