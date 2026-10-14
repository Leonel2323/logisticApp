const { normalizeContainerNumber, CONTAINER_NUMBER_PATTERN } = require('../containerNumber');

describe('normalizeContainerNumber', () => {
  it('removes spaces and dashes and upper-cases the number', () => {
    expect(normalizeContainerNumber(' mscu 123456-7 ')).toBe('MSCU1234567');
    expect(normalizeContainerNumber('MSCU1234567')).toBe('MSCU1234567');
  });

  it('returns a value that is not a string unchanged', () => {
    expect(normalizeContainerNumber(undefined)).toBeUndefined();
    expect(normalizeContainerNumber(null)).toBeNull();
    expect(normalizeContainerNumber(42)).toBe(42);
  });
});

describe('CONTAINER_NUMBER_PATTERN', () => {
  it('accepts 4 to 50 upper-case letters and digits only', () => {
    expect(CONTAINER_NUMBER_PATTERN.test('MSCU1234567')).toBe(true);
    expect(CONTAINER_NUMBER_PATTERN.test('ABCD')).toBe(true);
    expect(CONTAINER_NUMBER_PATTERN.test('A'.repeat(50))).toBe(true);
    expect(CONTAINER_NUMBER_PATTERN.test('ABC')).toBe(false);
    expect(CONTAINER_NUMBER_PATTERN.test('A'.repeat(51))).toBe(false);
    expect(CONTAINER_NUMBER_PATTERN.test('mscu1234567')).toBe(false);
    expect(CONTAINER_NUMBER_PATTERN.test('MSCU/123456')).toBe(false);
  });
});
