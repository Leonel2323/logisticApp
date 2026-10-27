const { translateMessage } = require('../translate');

describe('translateMessage', () => {
  it('returns French messages untouched', () => {
    expect(translateMessage('Token invalide ou expiré.', 'fr')).toBe('Token invalide ou expiré.');
  });

  it('translates an exact message', () => {
    expect(translateMessage('Token invalide ou expiré.', 'en')).toBe('Invalid or expired token.');
    expect(translateMessage('Accès refusé : permissions insuffisantes.', 'en')).toBe('Access denied: insufficient permissions.');
  });

  it('translates a message that carries a value (plate, number, count)', () => {
    expect(translateMessage('Route introuvable : GET /api/x', 'en')).toBe('Route not found: GET /api/x');
    expect(translateMessage('Le véhicule TRSRLT0018 est en maintenance : il ne peut pas partir en mission.', 'en')).toBe(
      'Vehicle TRSRLT0018 is under maintenance: it cannot go on a mission.'
    );
    expect(translateMessage('Le numéro de conteneur "MSCU1234567" est déjà utilisé.', 'en')).toBe('Container number "MSCU1234567" is already in use.');
    expect(translateMessage('La période ne peut pas dépasser 366 jours.', 'en')).toBe('The period cannot exceed 366 days.');
    expect(translateMessage("Le véhicule #77 n'existe pas.", 'en')).toBe('Vehicle #77 does not exist.');
  });

  it('translates the default Joi messages, whatever the field', () => {
    expect(translateMessage('booking_id est requis.', 'en')).toBe('booking_id is required.');
    expect(translateMessage('quantity doit être supérieur ou égal à 1.', 'en')).toBe('quantity must be greater than or equal to 1.');
    expect(translateMessage('items[0].id doit être un entier.', 'en')).toBe('items[0].id must be an integer.');
    expect(translateMessage("limit n'est pas autorisé.", 'en')).toBe('limit is not allowed.');
  });

  it('keeps an untranslated message in French, never empty', () => {
    expect(translateMessage('Une phrase pas encore traduite.', 'en')).toBe('Une phrase pas encore traduite.');
  });

  it('keeps a message in an unknown language as is', () => {
    expect(translateMessage('Token invalide ou expiré.', 'de')).toBe('Token invalide ou expiré.');
  });

  it('never fails on something that is not a message', () => {
    [undefined, null, 12, {}, ['a']].forEach((value) => expect(translateMessage(value, 'en')).toBe(value));
  });

  it.each(['constructor', '__proto__', 'toString', 'hasOwnProperty'])('does not read %s from the prototype', (word) => {
    expect(translateMessage(word, 'en')).toBe(word);
  });

  it('is idempotent: an English message goes through again unchanged', () => {
    const once = translateMessage('Token invalide ou expiré.', 'en');
    expect(translateMessage(once, 'en')).toBe(once);
  });
});
