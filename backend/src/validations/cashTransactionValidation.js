const Joi = require('joi');
const { daySchema } = require('./dates');

// Plafond de la colonne decimal(15, 2).
const MAX_AMOUNT = 9999999999999.99;

// Le solde (balance_after), l'auteur et le lien de contre-écriture sont fixés par le serveur :
// envoyés par le client, ils sont ignorés.
const create = Joi.object({
  transaction_type: Joi.string().valid('IN', 'OUT').required().messages({
    'any.only': "Le type d'opération doit être IN (entrée) ou OUT (sortie).",
    'any.required': "Le type d'opération est requis.",
  }),
  // precision(2) de Joi arrondirait en silence (10.005 → 10.01) : on refuse explicitement plus de
  // 2 décimales, d'après l'écriture du nombre (19.99 * 100 n'est pas un entier en virgule flottante).
  amount: Joi.number()
    .positive()
    .max(MAX_AMOUNT)
    // Le signe relève de « positif » : seul le nombre de décimales est contrôlé ici.
    .custom((value, helpers) => (/^-?\d+(\.\d{1,2})?$/.test(String(value)) ? value : helpers.error('amount.decimals')))
    .required()
    .messages({
      'number.base': 'Le montant doit être un nombre.',
      'number.positive': 'Le montant doit être positif.',
      'amount.decimals': 'Le montant ne peut pas avoir plus de 2 décimales.',
      'number.max': `Le montant ne doit pas dépasser ${MAX_AMOUNT}.`,
      'any.required': 'Le montant est requis.',
    }),
  transaction_date: daySchema("La date de l'opération", { notInFuture: true }).required(),
  description: Joi.string().trim().max(255).allow('', null),
  beneficiary: Joi.string().trim().max(255).allow('', null),
  reference: Joi.string().trim().max(100).allow('', null),
});

const reverse = Joi.object({
  reason: Joi.string().trim().min(3).max(500).required().messages({
    'string.base': 'Le motif de la contre-écriture doit être une chaîne de caractères.',
    'string.empty': 'Le motif de la contre-écriture est requis.',
    'string.min': 'Le motif de la contre-écriture doit contenir au moins {#limit} caractères.',
    'string.max': 'Le motif de la contre-écriture ne doit pas dépasser {#limit} caractères.',
    'any.required': 'Le motif de la contre-écriture est requis.',
  }),
});

const list = Joi.object({
  transaction_type: Joi.string().valid('IN', 'OUT'),
  from: daySchema('La date de début'),
  to: daySchema('La date de fin'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(200).default(50),
});

module.exports = { create, reverse, list, MAX_AMOUNT };
