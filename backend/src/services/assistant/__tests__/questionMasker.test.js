const { maskQuestion } = require('../questionMasker');
const { TokenMap } = require('../tokenMap');

const MENTIONS = {
  clients: [
    { id: 308, name: 'Hauts Plateaux Agro SARL', code: 'CLI0020' },
    { id: 309, name: 'Hauts Plateaux Café SA', code: 'CLI0021' },
    { id: 325, name: 'Bangui Matériaux & Équipements', code: 'CLI0037' },
  ],
  bookings: [{ id: 1186, booking_number: 'DLA9697226' }],
  containers: [{ id: 5398, container_number: 'HLXU3523270' }],
  files: [{ id: 3, number: 'DEB2600002' }],
  invoices: [{ id: 1, number: 'SPC2600001' }],
  vehicles: [{ id: 160, plate_number: 'LT315LB' }],
  drivers: [{ id: 208, first_name: 'Christian', last_name: 'Tchoupo' }],
};
const empty = { clients: [], bookings: [], containers: [], files: [], invoices: [], vehicles: [], drivers: [] };

describe('maskQuestion', () => {
  it('replaces every known entity by its token, case-insensitively', () => {
    const tm = new TokenMap();
    const { text, ambiguous } = maskQuestion(
      'Combien doit hauts plateaux agro sarl sur le booking dla9697226 et le conteneur HLXU3523270 ?',
      MENTIONS,
      tm,
      'fr'
    );
    expect(ambiguous).toEqual([]);
    expect(text).toBe('Combien doit [CLIENT_1] sur le booking [BOOKING_1] et le conteneur [CONTENEUR_1] ?');
    expect(tm.idOf('[CLIENT_1]', 'CLIENT')).toBe(308);
  });

  it('recognises codes, file and invoice numbers, plates and drivers (both name orders)', () => {
    const { text } = maskQuestion(
      'CLI0037, DEB2600002, SPC2600001, LT315LB, Tchoupo Christian et Christian Tchoupo',
      MENTIONS,
      new TokenMap(),
      'fr'
    );
    expect(text).toBe('[CLIENT_1], [DOSSIER_1], [FACTURE_1], [VEHICULE_1], [CHAUFFEUR_1] et [CHAUFFEUR_1]');
  });

  it('reports an ambiguous partial name instead of guessing', () => {
    const { ambiguous } = maskQuestion('Que doit Hauts Plateaux ?', MENTIONS, new TokenMap(), 'fr');
    expect(ambiguous).toEqual([
      {
        fragment: 'Hauts Plateaux',
        candidates: [
          { kind: 'CLIENT', id: 308, label: 'Hauts Plateaux Agro SARL' },
          { kind: 'CLIENT', id: 309, label: 'Hauts Plateaux Café SA' },
        ],
      },
    ]);
  });

  it('a full name wins over the shared prefix', () => {
    const { text, ambiguous } = maskQuestion('Et Hauts Plateaux Café SA ?', MENTIONS, new TokenMap(), 'fr');
    expect(ambiguous).toEqual([]);
    expect(text).toBe('Et [CLIENT_1] ?');
  });

  it('does not match inside a longer word', () => {
    const { text } = maskQuestion('LT315LBX', MENTIONS, new TokenMap(), 'fr');
    expect(text).toBe('LT315LBX');
  });

  it('masks e-mails and phone numbers typed by the user', () => {
    const fr = maskQuestion('Écris à jean.dupont@mail.cm ou au +237 6 99 01 02 86, ou 699 01 02 86', empty, new TokenMap(), 'fr');
    expect(fr.text).toBe('Écris à ‹e-mail› ou au ‹téléphone›, ou ‹téléphone›');
    expect(maskQuestion('mail a@b.co', empty, new TokenMap(), 'en').text).toBe('mail ‹email›');
  });

  it('never sends the rest of a client name in clear: the longest prefix typed becomes the token', () => {
    const mentions = { ...empty, clients: [{ id: 299, name: 'Minoterie de Bonabéri SARL', code: 'CLI0011' }] };
    expect(maskQuestion('Combien doit Minoterie de Bonabéri ?', mentions, new TokenMap(), 'fr').text).toBe('Combien doit [CLIENT_1] ?');
    expect(maskQuestion('Combien doit minoterie de bonabéri sarl ?', mentions, new TokenMap(), 'fr').text).toBe('Combien doit [CLIENT_1] ?');
    expect(maskQuestion('Et Minoterie de ?', mentions, new TokenMap(), 'fr').text).toBe('Et [CLIENT_1] ?');
  });

  it('keeps an ambiguous prefix ambiguous, but a longer prefix that names one client wins', () => {
    const { text, ambiguous } = maskQuestion('Que doit Hauts Plateaux Agro ?', MENTIONS, new TokenMap(), 'fr');
    expect(ambiguous).toEqual([]);
    expect(text).toBe('Que doit [CLIENT_1] ?');
  });

  it('does not take an amount in FCFA for a phone number', () => {
    const tm = new TokenMap();
    expect(maskQuestion('Factures de plus de 200 000 000 FCFA ?', empty, tm, 'fr').text).toBe('Factures de plus de 200 000 000 FCFA ?');
    expect(maskQuestion('Plus de 600000000 F CFA ou 250 000 000 XAF ?', empty, tm, 'fr').text).toBe('Plus de 600000000 F CFA ou 250 000 000 XAF ?');
    expect(maskQuestion('Reste 699 01 02 86 francs CFA', empty, tm, 'fr').text).toBe('Reste 699 01 02 86 francs CFA');
    // Sans unité, la prudence l'emporte : masqué comme un téléphone.
    expect(maskQuestion('Appelle le 677 12 34 56', empty, tm, 'fr').text).toBe('Appelle le ‹téléphone›');
  });
});
