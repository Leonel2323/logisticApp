const Joi = require('joi');
const { ROLES } = require('../config/permissions');
const { LANGUAGES, DEFAULT_LANGUAGE } = require('../constants/languages');
const { emailAddress } = require('./emailValidation');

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

// Langue de l'interface et des messages du serveur : français ou anglais.
const language = Joi.string()
  .valid(...LANGUAGES)
  .messages({
    'any.only': 'La langue doit être fr (français) ou en (anglais).',
    'string.base': 'La langue doit être fr (français) ou en (anglais).',
    'string.empty': 'La langue doit être fr (français) ou en (anglais).',
  });

const create = Joi.object({
  full_name: fullName.required(),
  email: emailAddress().required(),
  role: role.required(),
  can_import: canImport.default(false),
  // Facultative : le compte démarre en français ; l'utilisateur change la sienne depuis son profil.
  language: language.default(DEFAULT_LANGUAGE),
  temporary_password: passwordSchema('Le mot de passe temporaire'),
});

// Le mot de passe ne se modifie pas ici (reset-password). L'e-mail, identifiant de connexion, se corrige
// ici par un administrateur.
const update = Joi.object({
  full_name: fullName,
  email: emailAddress(),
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

module.exports = { create, update, list, resetPassword, passwordSchema, fullName, language, MAX_PASSWORD_BYTES };
