const { normalizeContainerNumber } = require('../containerNumber');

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
