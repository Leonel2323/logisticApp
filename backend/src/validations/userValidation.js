const Joi = require('joi');
const { ROLES } = require('../config/permissions');

// bcrypt n'utilise que les 72 premiers octets : au-delà, la fin du mot de passe serait
// ignorée sans erreur. On mesure en octets (un caractère accentué en occupe 2).
const MAX_PASSWORD_BYTES = 72;

/** Mot de passe de 12 caractères minimum et 72 octets maximum, messages préfixés par `label`. */
function passwordSchema(label) {
  return Joi.string()
    .min(12)
    .custom((value, helpers) => (Buffer.byteLength(value, 'utf8') > MAX_PASSWORD_BYTES ? helpers.error('password.bytes') : value))
    .required()
    .messages({
      'string.base': `${label} doit être une chaîne de caractères.`,
      'string.empty': `${label} est requis.`,
      'string.min': `${label} doit contenir au moins {#limit} caractères.`,
      'password.bytes': `${label} ne doit pas dépasser ${MAX_PASSWORD_BYTES} octets.`,
      'any.required': `${label} est requis.`,
    });
}

const fullName = Joi.string().trim().min(2).max(255).messages({
  'string.base': 'Le nom complet doit être une chaîne de caractères.',
  'string.empty': 'Le nom complet est requis.',
  'string.min': 'Le nom complet doit contenir au moins {#limit} caractères.',
  'string.max': 'Le nom complet ne doit pas dépasser {#limit} caractères.',
  'any.required': 'Le nom complet est requis.',
});

const role = Joi.string()
  .valid(...ROLES)
  .messages({
    'any.only': 'Le rôle doit être admin, supervisor, operator ou viewer.',
    'any.required': 'Le rôle est requis.',
  });

const canImport = Joi.boolean().messages({ 'boolean.base': 'La délégation de l\'import doit être vrai ou faux.' });

const create = Joi.object({
  full_name: fullName.required(),
  email: Joi.string().trim().lowercase().email().max(255).required().messages({
    'string.base': "L'email doit être une chaîne de caractères.",
    'string.empty': "L'email est requis.",
    'string.email': "L'email doit être une adresse valide.",
    'any.required': "L'email est requis.",
  }),
  role: role.required(),
  can_import: canImport.default(false),
  temporary_password: passwordSchema('Le mot de passe temporaire'),
});

// L'e-mail et le mot de passe ne se modifient pas ici (mot de passe : reset-password).
const update = Joi.object({
  full_name: fullName,
  role,
  can_import: canImport,
  is_active: Joi.boolean().messages({ 'boolean.base': 'Le statut actif doit être vrai ou faux.' }),
})
  .min(1)
  .messages({ 'object.min': 'Indiquez au moins un champ à modifier.' });

// Liste des comptes : 10 par page par défaut, comme les autres modules.
const list = Joi.object({
  role: Joi.string().valid(...ROLES),
  is_active: Joi.boolean(),
  must_change_password: Joi.boolean(),
  search: Joi.string().trim().allow('').max(100).messages({ 'string.max': 'La recherche ne doit pas dépasser 100 caractères.' }),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
}).custom((value) => {
  // Recherche vide : aucun filtre (une URL « ?search= » ne change rien).
  if (value.search === '') {
    const { search: _search, ...rest } = value;
    return rest;
  }
  return value;
});

const resetPassword = Joi.object({
  temporary_password: passwordSchema('Le mot de passe temporaire'),
});

module.exports = { create, update, list, resetPassword, passwordSchema, fullName, MAX_PASSWORD_BYTES };
