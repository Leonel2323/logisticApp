const Joi = require('joi');
const { emailAddress, EMAIL_MAX } = require('../emailValidation');

const run = (schema, value) => schema.validate(value, { abortEarly: false });
const required = Joi.object({ email: emailAddress().required() });
const optional = Joi.object({ email: emailAddress().allow('', null) });

describe('emailAddress', () => {
  it.each(['jean@sobro.cm', 'jean.paul+fret@sobro-logistics.com', 'a@b.co', 'prenom_nom@sub.domaine.cm'])('accepts %s', (email) => {
    expect(run(required, { email }).error).toBeUndefined();
  });

  it('removes the spaces around the address and lowercases it', () => {
    expect(run(required, { email: '  Jean.Paul@SOBRO.cm ' }).value.email).toBe('jean.paul@sobro.cm');
  });

  it.each([
    ['sans arobase', 'jean.sobro.cm'],
    ['sans domaine', 'jean@'],
    ['sans partie locale', '@sobro.cm'],
    ['domaine sans point', 'jean@sobro'],
    ['deux arobases', 'jean@@sobro.cm'],
    ['espace dans l’adresse', 'jean paul@sobro.cm'],
    ['points consécutifs', 'jean..paul@sobro.cm'],
    ['point final', 'jean.@sobro.cm'],
    ['extension inconnue', 'jean@sobro.invalidtld'],
    ['extension d’un caractère', 'jean@sobro.c'],
    ['virgule', 'jean,paul@sobro.cm'],
  ])('refuses an address %s', (_label, email) => {
    expect(run(required, { email }).error.details[0].message).toBe("L'adresse e-mail n'est pas valide.");
  });

  it('refuses an address over 254 characters, the limit of the standard', () => {
    const email = `${'a'.repeat(EMAIL_MAX)}@sobro.cm`;
    expect(run(required, { email }).error.details.map((detail) => detail.message)).toContain("L'adresse e-mail ne doit pas dépasser 254 caractères.");
  });

  it('refuses a missing, empty or non-text value, in French', () => {
    expect(run(required, {}).error.details[0].message).toBe("L'adresse e-mail est requise.");
    expect(run(required, { email: '   ' }).error.details[0].message).toBe("L'adresse e-mail est requise.");
    expect(run(required, { email: 42 }).error.details[0].message).toBe("L'adresse e-mail doit être une chaîne de caractères.");
  });

  it('can be left empty where the field is optional, but never invalid', () => {
    expect(run(optional, { email: '' }).error).toBeUndefined();
    expect(run(optional, { email: null }).error).toBeUndefined();
    expect(run(optional, {}).error).toBeUndefined();
    expect(run(optional, { email: 'pas-un-email' }).error.details[0].message).toBe("L'adresse e-mail n'est pas valide.");
  });
});
