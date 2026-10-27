const { generateToken, hashToken, isWellFormedToken, generateVerificationCode, sameCode } = require('../shareToken');
const { VERIFICATION_CODE_PATTERN } = require('../../constants/exits');

describe('shareToken', () => {
  it('generates a 256-bit URL-safe token, different every time', () => {
    const tokens = new Set(Array.from({ length: 200 }, generateToken));
    expect(tokens.size).toBe(200);
    for (const token of tokens) expect(isWellFormedToken(token)).toBe(true);
  });

  it('hashes to a stable 64-character hex fingerprint that is not the token', () => {
    const token = generateToken();
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).not.toContain(token);
    expect(hashToken(token)).not.toBe(hashToken(generateToken()));
  });

  it.each([[undefined], [null], [''], ['short'], ['a'.repeat(44)], ['a'.repeat(42) + '!'], [42], [{}]])(
    'rejects the malformed token %p before it can reach the database',
    (value) => expect(isWellFormedToken(value)).toBe(false)
  );

  it('generates verification codes that match the database constraint and avoid look-alike characters', () => {
    for (let i = 0; i < 300; i += 1) {
      const code = generateVerificationCode();
      expect(code).toMatch(VERIFICATION_CODE_PATTERN);
      expect(code).not.toMatch(/[O0I1]/);
    }
  });

  it('compares codes strictly', () => {
    expect(sameCode('ABCDEFGH2345', 'ABCDEFGH2345')).toBe(true);
    expect(sameCode('ABCDEFGH2345', 'ABCDEFGH2346')).toBe(false);
    expect(sameCode('ABCDEFGH2345', 'ABC')).toBe(false);
    expect(sameCode('ABCDEFGH2345', undefined)).toBe(false);
  });
});
