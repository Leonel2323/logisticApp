const { normalizePermitNumber } = require('../permitNumber');

describe('normalizePermitNumber', () => {
  it('uppercases and removes every space', () => {
    expect(normalizePermitNumber(' cm-pl 000001 ')).toBe('CM-PL000001');
    expect(normalizePermitNumber('ab\t12')).toBe('AB12');
  });

  it('leaves non-strings untouched (Joi or the model will refuse them)', () => {
    expect(normalizePermitNumber(null)).toBeNull();
    expect(normalizePermitNumber(12)).toBe(12);
    expect(normalizePermitNumber(undefined)).toBeUndefined();
  });
});
