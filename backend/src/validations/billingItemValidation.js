const Joi = require('joi');
const { NATURES, RECEIPT_TYPES } = require('../constants/billing');

const PRICE_MESSAGE = 'Le prix par défaut doit être un nombre entier de francs, positif ou nul.';

// Cohérence nature / compte / pièces et verrouillage après usage : services/billingItemRules.js (400, 409).
const fields = {
  code: Joi.string()
    .trim()
    .uppercase()
    .pattern(/^[A-Z0-9_]{2,30}$/)
    .messages({
      'string.empty': 'Le code du libellé est requis.',
      'string.pattern.base': 'Le code du libellé doit contenir 2 à 30 lettres, chiffres ou « _ ».',
      'any.required': 'Le code du libellé est requis.',
    }),
  label: Joi.string().trim().min(2).max(120).messages({
    'string.empty': 'Le libellé est requis.',
    'string.min': 'Le libellé doit contenir au moins 2 caractères.',
    'string.max': 'Le libellé ne doit pas dépasser 120 caractères.',
    'any.required': 'Le libellé est requis.',
  }),
  nature: Joi.string()
    .valid(...NATURES)
    .messages({
      'any.only': 'La nature doit être prestation, débours ou caution.',
      'string.empty': 'La nature est requise.',
      'any.required': 'La nature est requise.',
    }),
  account_number: Joi.string()
    .trim()
    .pattern(/^[0-9]{2,10}$/)
    .messages({
      'string.empty': 'Le compte est requis.',
      'string.pattern.base': 'Le compte doit être un numéro du plan comptable.',
      'any.required': 'Le compte est requis.',
    }),
  allowed_receipt_types: Joi.array()
    .items(Joi.string().valid(...RECEIPT_TYPES).messages({ 'any.only': 'Ce type de pièce est inconnu.' }))
    .unique()
    .messages({
      'array.base': 'Les types de pièce doivent être une liste.',
      'array.unique': 'Chaque type de pièce ne doit apparaître qu’une seule fois.',
    }),
  default_price: Joi.number().integer().min(0).max(Number.MAX_SAFE_INTEGER).allow(null).messages({
    'number.base': PRICE_MESSAGE,
    'number.integer': PRICE_MESSAGE,
    'number.min': PRICE_MESSAGE,
    'number.max': PRICE_MESSAGE,
  }),
  active: Joi.boolean().messages({ 'boolean.base': 'Le statut actif doit être vrai ou faux.' }),
};

const create = Joi.object({
  ...fields,
  code: fields.code.required(),
  label: fields.label.required(),
  nature: fields.nature.required(),
  account_number: fields.account_number.required(),
  allowed_receipt_types: fields.allowed_receipt_types.default([]),
});

const update = Joi.object(fields).min(1).messages({ 'object.min': 'Aucune modification fournie.' });

const list = Joi.object({
  search: Joi.string().trim().min(1).max(100),
  nature: Joi.string().valid(...NATURES).messages({ 'any.only': 'La nature doit être prestation, débours ou caution.' }),
  active: Joi.boolean(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

module.exports = { create, update, list };
