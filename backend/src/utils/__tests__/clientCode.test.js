const { CLIENT_CODE_PATTERN, parseClientCodeNumber, formatClientCode, nextClientCode } = require('../clientCode');

describe('parseClientCodeNumber', () => {
  it.each([
    ['CLI0052', 52],
    ['CLI1', 1],
    ['CLI123456789', 123456789],
  ])('reads %s as %d', (code, number) => {
    expect(parseClientCodeNumber(code)).toBe(number);
  });

  it.each([['CLI1234567890'], ['CLI99999999999999999'], ['cli0001'], ['CLI'], ['FOU0001'], ['CLI00A1'], [null], [undefined]])(
    'ignores the out-of-format code %p',
    (code) => {
      expect(parseClientCodeNumber(code)).toBeNull();
    }
  );
});

describe('formatClientCode', () => {
  it('pads to 4 digits, then grows past 9999', () => {
    expect(formatClientCode(1)).toBe('CLI0001');
    expect(formatClientCode(52)).toBe('CLI0052');
    expect(formatClientCode(10000)).toBe('CLI10000');
  });
});

describe('nextClientCode', () => {
  it('follows the highest valid code, whatever the order', () => {
    expect(nextClientCode(['CLI0003', 'CLI0051', 'CLI0007'])).toBe('CLI0052');
  });

  it('ignores oversized and out-of-format codes', () => {
    expect(nextClientCode(['CLI0010', 'CLI99999999999999999', 'SOBRO-01', null])).toBe('CLI0011');
  });

  it('starts at CLI0001', () => {
    expect(nextClientCode([])).toBe('CLI0001');
  });
});

describe('CLIENT_CODE_PATTERN', () => {
  it('is the PostgreSQL-compatible version of the same rule', () => {
    expect(CLIENT_CODE_PATTERN).toBe('^CLI[0-9]{1,9}$');
  });
});
