// Chaque message que peut produire la validation d'une sortie ou d'un lien de partage a sa version anglaise.
const v = require('../../validations/exitValidation');
const { joiPrefs } = require('../../validations/joiMessages');
const { translateMessage } = require('../../utils/translate');

const OPTIONS = { ...joiPrefs, abortEarly: false, stripUnknown: true };
const VALID = { vehicle_id: 7, destination_type: 'client', destination_name: 'CAMRAIL', reason: 'livraison', processed: false };
const long = (n) => 'x'.repeat(n);

const CASES = [
  [v.exit, {}],
  [v.exit, { ...VALID, vehicle_id: 'abc', driver_id: 0 }],
  [v.exit, { ...VALID, vehicle_id: 99999999999, driver_id: 1.5 }],
  [v.exit, { ...VALID, destination_type: 'maison', reason: 'vacances', processed: 'peut-être' }],
  [v.exit, { ...VALID, destination_name: long(151), destination_address: long(256), seal_number: long(51), notes: long(501) }],
  [v.exit, { ...VALID, destination_name: 42, destination_address: 42, notes: 42 }],
  [v.exit, { ...VALID, reason: 'autre', reason_note: long(256) }],
  [v.exit, { ...VALID, reason: 'autre' }],
  [v.exit, { ...VALID, reason: 'export', vessel_name: long(101), voyage_number: long(51) }],
  [v.exit, { ...VALID, reason: 'export' }],
  [v.exit, { ...VALID, vessel_name: 'MSC', voyage_number: '1' }],
  [v.exit, { ...VALID, notes: 'ok', assign_driver: 'peut-être' }],
  [v.exit, { ...VALID, notes: '   ', assign_driver: true }],
  [v.cancelExit, { reason: 'ab' }],
  [v.cancelExit, {}],
  [v.shareLink, { expires_in_hours: 0, language: 'de' }],
  [v.shareLink, { expires_in_hours: 1000 }],
  [v.shareLink, { expires_in_hours: 1.5 }],
  [v.shareLink, { expires_in_hours: 'abc' }],
  [v.pdfQuery, { download: 'oui', lang: 'de' }],
  [v.suggestionsQuery, { q: long(101) }],
  [v.linkParams, { id: 'x', linkId: -1 }],
  [v.tokenParams, { token: 'court' }],
  [v.verifyParams, { number: 'x', code: 'y' }],
];

const messagesOf = ([schema, payload]) => {
  const { error } = schema.validate(payload, OPTIONS);
  return error ? error.details.map((detail) => detail.message) : [];
};

describe('English version of the exit validation messages', () => {
  const all = [...new Set(CASES.flatMap(messagesOf))];

  it('produces messages to translate', () => {
    expect(all.length).toBeGreaterThan(20);
  });

  it.each(all)('translates « %s »', (message) => {
    const english = translateMessage(message, 'en');
    expect(english).not.toBe(message);
    // Une vraie phrase anglaise : plus aucun libellé français ne reste (« Le », « La », « doit », « est »).
    expect(english).not.toMatch(/\b(Le|La|Les|doit|est|requis|dépasser)\b/);
  });

  it('keeps the numbers and the lists in the translation', () => {
    expect(translateMessage('Le type de destination doit être client, parc, terminal ou autre.', 'en')).toBe('The destination type must be client, parc, terminal or autre.');
    expect(translateMessage('Les observations ne doivent pas dépasser 500 caractères.', 'en')).toBe('The remarks must not exceed 500 characters.');
    expect(translateMessage('Les observations doivent contenir au moins 3 caractères.', 'en')).toBe('The remarks must contain at least 3 characters.');
    expect(translateMessage("Le véhicule TRSRLT0018 a déjà un chauffeur affecté : l'affectation durable ne concerne qu'un véhicule sans chauffeur.", 'en')).toBe(
      'Vehicle TRSRLT0018 already has an assigned driver: a lasting assignment only applies to a vehicle without a driver.'
    );
    expect(translateMessage("La durée de validité doit être d'au moins 1 heure.", 'en')).toBe('The validity period must be at least 1 hour.');
    expect(translateMessage('La durée de validité ne doit pas dépasser 720 heures.', 'en')).toBe('The validity period must not exceed 720 hours.');
    expect(translateMessage("Ce bon a déjà 20 liens actifs : révoquez-en un avant d'en créer un autre.", 'en')).toBe(
      'This slip already has 20 active links: revoke one before creating another.'
    );
  });
});
