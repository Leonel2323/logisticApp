const Joi = require('joi');
const { CLIENT_TYPES, DEFAULT_CLIENT_TYPE } = require('../constants/clientTypes');
const { emailAddress } = require('./emailValidation');
const { niu, rccm, cniNumber } = require('./legalIds');

// Catégorie inconnue : les libellés vus à l'écran, jamais les codes techniques.
const CATEGORY_MESSAGE = 'La catégorie doit être Intermédiaire, IMP/EXP, Hinterland ou Particulier.';

// Saisie brute (espaces, tirets, indicatif…) : clientModel la convertit au
// format international E.164 et refuse un numéro invalide.
const PHONE_INPUT_MAX = 30;

// Champs communs à la création et à la modification. L'unicité du nom et du
// code est vérifiée par clientModel (409), pas ici.
const fields = {
  // Optionnel : généré par clientModel (CLI0001, CLI0002…) s'il est absent.
  code: Joi.string().trim().min(2).max(20).allow('', null).messages({
    'string.min': 'Le code client doit contenir au moins 2 caractères.',
    'string.max': 'Le code client ne doit pas dépasser 20 caractères.',
  }),
  name: Joi.string().trim().min(2).max(255).messages({
    'string.empty': 'Le nom du client est requis.',
    'string.min': 'Le nom du client doit contenir au moins 2 caractères.',
    'string.max': 'Le nom du client ne doit pas dépasser 255 caractères.',
    'any.required': 'Le nom du client est requis.',
  }),
  type: Joi.string()
    .valid(...CLIENT_TYPES)
    .messages({ 'any.only': CATEGORY_MESSAGE }),
  phone: Joi.string().trim().max(PHONE_INPUT_MAX).allow('', null).messages({
    'string.max': `Le numéro de téléphone ne doit pas dépasser ${PHONE_INPUT_MAX} caractères.`,
  }),
  // 2 numéros maximum par client : phone + phone_2 (différent du premier).
  phone_2: Joi.string()
    .trim()
    .max(PHONE_INPUT_MAX)
    .allow('', null)
    .invalid(Joi.ref('phone'))
    .messages({
      'string.max': `Le second numéro ne doit pas dépasser ${PHONE_INPUT_MAX} caractères.`,
      'any.invalid': 'Le second numéro doit être différent du premier.',
    }),
  email: emailAddress().allow('', null),
  country: Joi.string().trim().max(100).allow('', null).messages({
    'string.max': 'Le pays ne doit pas dépasser 100 caractères.',
  }),
  region: Joi.string().trim().max(100).allow('', null).messages({
    'string.max': 'La région ne doit pas dépasser 100 caractères.',
  }),
  city: Joi.string().trim().max(100).allow('', null).messages({
    'string.max': 'La ville ne doit pas dépasser 100 caractères.',
  }),
  street: Joi.string().trim().max(255).allow('', null).messages({
    'string.max': "L'adresse ne doit pas dépasser 255 caractères.",
  }),
  // Identité légale, facultative à la saisie ; exigée à l'émission d'une facture selon la catégorie.
  // L'unicité du NIU est vérifiée par clientModel (409).
  niu: niu().allow('', null),
  rccm: rccm().allow('', null),
  cni_number: cniNumber().allow('', null),
};

const create = Joi.object({
  ...fields,
  name: fields.name.required(),
  type: fields.type.default(DEFAULT_CLIENT_TYPE),
});

// Pas de default sur type ici : sinon chaque modification repasserait le
// client en type « client ».
// Le code ne peut pas être vidé : il n'est généré qu'à la création.
const update = Joi.object({
  ...fields,
  code: Joi.string().trim().min(2).max(20).messages({
    'string.base': 'Le code client ne peut pas être vide.',
    'string.empty': 'Le code client ne peut pas être vide.',
    'string.min': 'Le code client doit contenir au moins 2 caractères.',
    'string.max': 'Le code client ne doit pas dépasser 20 caractères.',
  }),
})
  .min(1)
  .messages({ 'object.min': 'Aucune modification fournie.' });

const list = Joi.object({
  type: Joi.string()
    .valid(...CLIENT_TYPES)
    .messages({ 'any.only': CATEGORY_MESSAGE }),
  search: Joi.string().trim().min(1).max(100),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

module.exports = { create, update, list };
