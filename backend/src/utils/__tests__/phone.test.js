const { toE164, extractPhones, E164_PATTERN } = require('../phone');

describe('toE164', () => {
  it.each([
    ['699001122', '+237699001122'],
    ['699 00 11 22', '+237699001122'],
    ['699-00-11-22', '+237699001122'],
    ['699.00.11.22', '+237699001122'],
    ['+237 699 00 11 22', '+237699001122'],
    ['+237699001122', '+237699001122'],
    ['00237 699 00 11 22', '+237699001122'],
    ['237699001122', '+237699001122'],
    ['(+237) 699 00 11 22', '+237699001122'],
    ['222 42 12 34', '+237222421234'],
    ['+33 6 12 34 56 78', '+33612345678'],
    ['+234 803 123 4567', '+2348031234567'],
  ])('converts "%s" to %s', (input, expected) => {
    expect(toE164(input)).toBe(expected);
    expect(expected).toMatch(new RegExp(E164_PATTERN));
  });

  it.each([['12'], ['abc'], ['6'.repeat(25)], ['69900112'], ['+237 12'], [''], ['   '], [null], [undefined], [699001122]])(
    'returns null for %p',
    (input) => {
      expect(toE164(input)).toBeNull();
    }
  );
});

describe('extractPhones', () => {
  it.each([
    ['699001122 / 677001122'],
    ['699001122, 677001122'],
    ['699001122;677001122'],
    ['699001122 | 677001122'],
  ])('splits "%s"', (input) => {
    expect(extractPhones(input)).toEqual({ phones: ['+237699001122', '+237677001122'], invalid: [] });
  });

  it('removes duplicates written differently', () => {
    expect(extractPhones('699 00 11 22 / +237699001122')).toEqual({ phones: ['+237699001122'], invalid: [] });
  });

  it('keeps the unreadable parts aside', () => {
    expect(extractPhones('12 / 677 00 11 22 / n.c.')).toEqual({ phones: ['+237677001122'], invalid: ['12', 'n.c.'] });
  });

  it.each([[null], [undefined], [''], [' / ']])('returns nothing for %p', (input) => {
    expect(extractPhones(input)).toEqual({ phones: [], invalid: [] });
  });
});

describe('formatPhone', () => {
  const { formatPhone } = require('../phone');

  it('groups a Cameroonian number like the screens do (+237 6 99 00 11 22)', () => {
    expect(formatPhone('+237699001122')).toBe('+237 6 99 00 11 22');
    expect(formatPhone('+237233421100')).toBe('+237 2 33 42 11 00');
  });

  it('keeps a foreign number as stored', () => {
    expect(formatPhone('+33612345678')).toBe('+33612345678');
  });
});
