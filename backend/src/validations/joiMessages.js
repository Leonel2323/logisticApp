// Messages Joi par défaut en français. Les messages définis dans un schéma
// (.messages({...})) restent prioritaires ; ceux-ci couvrent tous les autres cas.
const messages = {
  'any.required': '{{#label}} est requis.',
  'any.only': "{{#label}} doit être l'une des valeurs suivantes : {{#valids}}.",
  'any.invalid': '{{#label}} contient une valeur interdite.',
  'string.base': '{{#label}} doit être une chaîne de caractères.',
  'string.empty': '{{#label}} ne doit pas être vide.',
  'string.min': '{{#label}} doit contenir au moins {{#limit}} caractères.',
  'string.max': '{{#label}} ne doit pas dépasser {{#limit}} caractères.',
  'string.email': '{{#label}} doit être une adresse email valide.',
  'string.alphanum': '{{#label}} doit être alphanumérique.',
  'string.pattern.base': "{{#label}} n'a pas le format attendu.",
  'number.base': '{{#label}} doit être un nombre.',
  'number.integer': '{{#label}} doit être un entier.',
  'number.positive': '{{#label}} doit être positif.',
  'number.min': '{{#label}} doit être supérieur ou égal à {{#limit}}.',
  'number.max': '{{#label}} doit être inférieur ou égal à {{#limit}}.',
  'boolean.base': '{{#label}} doit être vrai ou faux.',
  'date.base': '{{#label}} doit être une date valide.',
  'date.format': '{{#label}} doit être une date au format ISO 8601.',
  'date.min': '{{#label}} est antérieure à la date minimale autorisée.',
  'date.max': '{{#label}} est postérieure à la date maximale autorisée.',
  'array.base': '{{#label}} doit être une liste.',
  'object.base': '{{#label}} doit être un objet.',
  'object.unknown': "{{#label}} n'est pas autorisé.",
};

/** Préférences à passer à schema.validate() : messages français, libellés sans guillemets. */
const joiPrefs = {
  messages,
  errors: { wrap: { label: false, array: false } },
};

/**
 * Assemble plusieurs erreurs Joi en phrases lisibles.
 * @param {import('joi').ValidationError} error
 * @param {(message: string) => string} [translate] - traduit chaque message avant l'assemblage
 */
function formatJoiError(error, translate = (message) => message) {
  return error.details
    .map(({ message }) => translate(message))
    .map((message) => (/[.!?]$/.test(message) ? message : `${message}.`))
    .join(' ');
}

module.exports = { joiPrefs, formatJoiError };
