const { languageFromHeader, languageOf } = require('../language');

describe('languageFromHeader (Accept-Language)', () => {
  it.each([
    ['en', 'en'],
    ['en-GB', 'en'],
    ['en-US,en;q=0.9,fr;q=0.8', 'en'],
    ['fr', 'fr'],
    ['fr-CM', 'fr'],
    ['fr-FR,fr;q=0.9,en;q=0.8', 'fr'],
    // La première langue connue, dans l'ordre de préférence donné.
    ['de,en;q=0.8', 'en'],
    ['EN', 'en'],
  ])('reads %s as %s', (header, expected) => {
    expect(languageFromHeader(header)).toBe(expected);
  });

  it.each([undefined, null, '', '   ', 'de', 'zh-CN,ja;q=0.9', '*', 'en;q=0', ';;;'])('falls back to French for %j', (header) => {
    expect(languageFromHeader(header)).toBe('fr');
  });

  it('ignores a language the user refuses (q=0) and keeps looking', () => {
    expect(languageFromHeader('en;q=0, fr;q=0.5')).toBe('fr');
  });

  it('is not fooled by a very long or hostile header', () => {
    expect(languageFromHeader(`${'x'.repeat(10000)},en`)).toBe('fr');
    expect(languageFromHeader('en'.repeat(3000))).toBe('fr');
  });
});

describe('languageOf (request)', () => {
  it('uses the language of the connected account, never the header', () => {
    expect(languageOf({ user: { language: 'en' }, headers: { 'accept-language': 'fr' } })).toBe('en');
    expect(languageOf({ user: { language: 'fr' }, headers: { 'accept-language': 'en' } })).toBe('fr');
  });

  it('falls back to the header without an account (login), then to French', () => {
    expect(languageOf({ headers: { 'accept-language': 'en-GB' } })).toBe('en');
    expect(languageOf({ user: {}, headers: { 'accept-language': 'en' } })).toBe('en');
    expect(languageOf({ headers: {} })).toBe('fr');
    expect(languageOf({})).toBe('fr');
    expect(languageOf(undefined)).toBe('fr');
  });

  it('ignores an unknown language stored on the account', () => {
    expect(languageOf({ user: { language: 'de' }, headers: {} })).toBe('fr');
  });
});
