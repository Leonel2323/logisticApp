const fs = require('fs');
const path = require('path');
const { PLANNED_QUANTITY_MAX, BOOKING_NUMBER_PATTERN, BOOKING_STATUSES } = require('../bookings');

const MIGRATION = fs.readFileSync(
  path.join(__dirname, '../../db/migrations/20261021000001_bookings_planned_quantity_author.js'),
  'utf8'
);

describe('booking constants', () => {
  it('matches the planned quantity CHECK constraint of the migration', () => {
    expect(Number(MIGRATION.match(/const PLANNED_QUANTITY_MAX = (\d+);/)[1])).toBe(PLANNED_QUANTITY_MAX);
  });

  it('lists the computed statuses in the order of the filter cards, and cannot be modified', () => {
    expect(BOOKING_STATUSES).toEqual(['en_attente', 'en_cours', 'retard', 'cloture']);
    expect(Object.isFrozen(BOOKING_STATUSES)).toBe(true);
  });

  it('accepts the numbers printed by the shipping lines and refuses spaces', () => {
    ['ZU1400003', 'BK1400092', 'MSKU1234567', 'BK-2026/14'].forEach((number) => expect(BOOKING_NUMBER_PATTERN.test(number)).toBe(true));
    ['BK 1', 'B', '-BK1', 'bk1'].forEach((number) => expect(BOOKING_NUMBER_PATTERN.test(number)).toBe(false));
  });
});
