const Joi = require('joi');
const { RECEIPT_KINDS, PAYMENT_METHODS, AMOUNT_MAX } = require('../constants/billing');
const { daySchema } = require('./dates');
const { cancel } = require('./billingFileValidation');

// Encaissements. Le client, le dossier, l'auteur, la date de saisie et l'annulation ne viennent jamais du corps :
// le serveur les attribue (champs inconnus retirés par le middleware validate).

const text = (label, max) =>
  Joi.string()
    .trim()
    .max(max)
    .messages({
      'string.base': `${label} doit être un texte.`,
      'string.empty': `${label} est requis.`,
      'string.max': `${label} ne doit pas dépasser ${max} caractères.`,
    });

const create = Joi.object({
  kind: Joi.string()
    .valid(...RECEIPT_KINDS)
    .required()
    .messages({
      'any.only': 'Le type d’encaissement doit être : provision, règlement ou remboursement.',
      'string.base': 'Le type d’encaissement est requis.',
      'any.required': 'Le type d’encaissement est requis.',
    }),
  amount: Joi.number()
    .integer()
    .min(1)
    .max(AMOUNT_MAX)
    .required()
    .messages({
      'number.base': 'Le montant doit être un nombre entier de francs CFA.',
      'number.integer': 'Le montant doit être un nombre entier de francs CFA.',
      'number.min': 'Le montant doit être supérieur à zéro.',
      'number.max': 'Le montant est trop élevé.',
      'any.required': 'Le montant est requis.',
    }),
  received_on: daySchema('La date de l’encaissement', { notInFuture: true }).required(),
  method: Joi.string()
    .valid(...PAYMENT_METHODS)
    .required()
    .messages({
      'any.only': 'Le mode de paiement doit être : espèces, virement, chèque ou mobile money.',
      'string.base': 'Le mode de paiement est requis.',
      'any.required': 'Le mode de paiement est requis.',
    }),
  reference: text('La référence', 60).allow(null, ''),
  note: text('La note', 300).allow(null, ''),
}).custom((value, helpers) => {
  // Tout paiement hors espèces se retrouve sur un relevé ou un talon : la référence est exigée (aussi en base).
  if (value.method !== 'especes' && !(value.reference ?? '').trim()) return helpers.error('receipt.reference');
  return value;
}).messages({ 'receipt.reference': 'La référence est requise pour un paiement hors espèces.' });

module.exports = { create, reverse: cancel };
