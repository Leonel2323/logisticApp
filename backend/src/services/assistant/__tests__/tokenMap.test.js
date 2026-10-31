const { TokenMap, TOKEN_PATTERN } = require('../tokenMap');

// Intl sépare les milliers par une espace fine insécable : on compare sur des espaces simples.
const plain = (text) => text.replace(/[  ]/g, ' ');

describe('TokenMap', () => {
  it('gives the same token to the same entity and a new one to another', () => {
    const tm = new TokenMap();
    const a = tm.entity('CLIENT', 308, 'Hauts Plateaux Agro SARL');
    expect(a).toBe('[CLIENT_1]');
    expect(tm.entity('CLIENT', 308, 'Hauts Plateaux Agro SARL')).toBe(a);
    expect(tm.entity('CLIENT', 325, 'Bangui Matériaux')).toBe('[CLIENT_2]');
    expect(tm.entity('BOOKING', 1186, 'DLA9697226')).toBe('[BOOKING_1]');
    expect(tm.idOf('[CLIENT_2]', 'CLIENT')).toBe(325);
    expect(tm.idOf('[CLIENT_2]', 'BOOKING')).toBeUndefined();
  });

  it('keeps an entity known by its label only (no link)', () => {
    const tm = new TokenMap();
    expect(tm.entity('CLIENT', null, 'Fako Banana Growers Ltd')).toBe('[CLIENT_1]');
    expect(tm.entity('CLIENT', null, null)).toBeNull();
    expect(tm.render('[CLIENT_1]', 'fr')).toEqual([{ type: 'value', text: 'Fako Banana Growers Ltd' }]);
  });

  it('tokenizes values by kind and reuses a token for the same value', () => {
    const tm = new TokenMap();
    expect(tm.value('M', 35400)).toBe('[M1]');
    expect(tm.value('M', 35400)).toBe('[M1]');
    expect(tm.value('N', 35400)).toBe('[N1]');
    expect(tm.value('N', null)).toBeNull();
    expect(() => tm.value('N', 'abc')).toThrow();
    expect(() => tm.value('Z', 1)).toThrow();
  });

  it('renders values in the reader language, at Douala time', () => {
    const tm = new TokenMap();
    tm.value('M', 35400);
    tm.value('N', 1234);
    tm.value('D', '2026-10-31');
    tm.value('H', '2026-10-30T12:24:00.000Z');
    tm.value('X', 12.44);
    tm.value('PCT', 19.25);
    const fr = tm.render('[M1] · [N1] · [D1] · [H1] · [X1] · [PCT1]', 'fr').map((p) => p.text).join('');
    expect(plain(fr)).toBe('35 400 FCFA · 1 234 · 31/10/2026 · 30/10/2026 à 13:24 · 12,4 · 19,25 %');
    const en = tm.render('[M1] · [N1] · [D1] · [H1]', 'en').map((p) => p.text).join('');
    expect(plain(en)).toBe('35,400 FCFA · 1,234 · 31/10/2026 · 30/10/2026 at 13:24');
  });

  it('writes the currency once, even when the model repeats it after an amount', () => {
    const tm = new TokenMap();
    tm.value('M', 35400);
    const text = (lang) => plain(tm.render('Reste : [M1] FCFA, soit [M1] F CFA ou [M1] xaf ; [M1].', lang).map((p) => p.text).join(''));
    expect(text('fr')).toBe('Reste : 35 400 FCFA, soit 35 400 FCFA ou 35 400 FCFA ; 35 400 FCFA.');
    expect(text('en')).toBe('Reste : 35,400 FCFA, soit 35,400 FCFA ou 35,400 FCFA ; 35,400 FCFA.');
  });

  it('links an entity to its page when its id is known', () => {
    const tm = new TokenMap();
    tm.entity('CLIENT', 308, 'Hauts Plateaux Agro SARL');
    expect(tm.render('Client : [CLIENT_1].', 'fr')).toEqual([
      { type: 'text', text: 'Client : ' },
      { type: 'value', text: 'Hauts Plateaux Agro SARL', href: '/clients/308' },
      { type: 'text', text: '.' },
    ]);
  });

  it('survives a round trip through JSON (conversation saved in base)', () => {
    const tm = new TokenMap();
    tm.entity('CLIENT', 308, 'A');
    tm.value('M', 10);
    const copy = new TokenMap(JSON.parse(JSON.stringify(tm.toJSON())));
    expect(copy.entity('CLIENT', 308, 'A')).toBe('[CLIENT_1]');
    expect(copy.value('M', 20)).toBe('[M2]');
    expect(copy.has('[M1]')).toBe(true);
  });

  it('finds every token of a text', () => {
    expect('a [CLIENT_12] b [M3] c [PCT1]'.match(TOKEN_PATTERN)).toEqual(['[CLIENT_12]', '[M3]', '[PCT1]']);
  });
});
