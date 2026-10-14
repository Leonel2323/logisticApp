const { normalizePlateNumber, PLATE_NUMBER_PATTERN } = require('../plateNumber');

describe('normalizePlateNumber', () => {
  it('removes spaces and dashes and upper-cases the plate', () => {
    expect(normalizePlateNumber(' trsr lt-0018 ')).toBe('TRSRLT0018');
    expect(normalizePlateNumber('LT 123  AB')).toBe('LT123AB');
    expect(normalizePlateNumber('TRSRLT0018')).toBe('TRSRLT0018');
  });

  it('returns a value that is not a string unchanged', () => {
    expect(normalizePlateNumber(undefined)).toBeUndefined();
    expect(normalizePlateNumber(null)).toBeNull();
    expect(normalizePlateNumber(42)).toBe(42);
  });
});

describe('PLATE_NUMBER_PATTERN', () => {
  it('accepts 4 to 50 upper-case letters and digits only', () => {
    expect(PLATE_NUMBER_PATTERN.test('TRSRLT0018')).toBe(true);
    expect(PLATE_NUMBER_PATTERN.test('LT12')).toBe(true);
    expect(PLATE_NUMBER_PATTERN.test('A'.repeat(50))).toBe(true);
    expect(PLATE_NUMBER_PATTERN.test('LT1')).toBe(false);
    expect(PLATE_NUMBER_PATTERN.test('A'.repeat(51))).toBe(false);
    expect(PLATE_NUMBER_PATTERN.test('trsrlt0018')).toBe(false);
    expect(PLATE_NUMBER_PATTERN.test('LT/123')).toBe(false);
  });

  it('is the format enforced by the vehicles migration', () => {
    const fs = require('fs');
    const path = require('path');
    const migration = fs.readFileSync(
      path.join(__dirname, '../../db/migrations/20261017000001_vehicles_details_soft_delete.js'),
      'utf8'
    );
    expect(migration).toContain(`const PLATE_FORMAT = '${PLATE_NUMBER_PATTERN.source}'`);
  });
});
