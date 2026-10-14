const { BOOKING_NUMBER_SEQUENCE, formatBookingNumber } = require('../bookingNumber');

describe('formatBookingNumber', () => {
  it.each([
    [1, 'BK0001'],
    [52, 'BK0052'],
    [9999, 'BK9999'],
    [10000, 'BK10000'],
  ])('formats %d as %s', (number, expected) => {
    expect(formatBookingNumber(number)).toBe(expected);
  });
});

describe('BOOKING_NUMBER_SEQUENCE', () => {
  it('names the dedicated PostgreSQL sequence', () => {
    expect(BOOKING_NUMBER_SEQUENCE).toBe('booking_number_seq');
  });
});
