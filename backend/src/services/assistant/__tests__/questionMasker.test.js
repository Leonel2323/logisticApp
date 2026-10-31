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
});
