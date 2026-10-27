const Joi = require('joi');
const { THIRD_PARTY_KINDS } = require('../constants/billing');
const { niu } = require('./legalIds');

const KIND_MESSAGE = `La catégorie du tiers doit être : ${THIRD_PARTY_KINDS.join(', ')}.`;

// L'unicité du nom (sans casse ni accents), du code et du NIU est vérifiée par thirdPartyModel (409).
const fields = {
  // Optionnel : généré par thirdPartyModel (TIE0001, TIE0002…) s'il est absent.
  code: Joi.string()
    .trim()
    .uppercase()
    .pattern(/^[A-Z0-9-]{2,20}$/)
    .allow('', null)
    .messages({ 'string.pattern.base': 'Le code du tiers doit contenir 2 à 20 lettres, chiffres ou tirets.' }),
  name: Joi.string().trim().min(2).max(150).messages({
    'string.empty': 'Le nom du tiers est requis.',
    'string.min': 'Le nom du tiers doit contenir au moins 2 caractères.',
    'string.max': 'Le nom du tiers ne doit pas dépasser 150 caractères.',
    'any.required': 'Le nom du tiers est requis.',
  }),
  kind: Joi.string()
    .valid(...THIRD_PARTY_KINDS)
    .messages({
      'any.only': KIND_MESSAGE,
      'string.empty': 'La catégorie du tiers est requise.',
      'any.required': 'La catégorie du tiers est requise.',
    }),
  niu: niu().allow('', null),
  active: Joi.boolean().messages({ 'boolean.base': 'Le statut actif doit être vrai ou faux.' }),
};

const create = Joi.object({ ...fields, name: fields.name.required(), kind: fields.kind.required() });

const update = Joi.object({
  ...fields,
  code: fields.code.disallow('', null).messages({ 'any.invalid': 'Le code du tiers ne peut pas être vide.' }),
})
  .min(1)
  .messages({ 'object.min': 'Aucune modification fournie.' });

const list = Joi.object({
  search: Joi.string().trim().min(1).max(100),
  kind: Joi.string().valid(...THIRD_PARTY_KINDS).messages({ 'any.only': KIND_MESSAGE }),
  active: Joi.boolean(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

module.exports = { create, update, list };
