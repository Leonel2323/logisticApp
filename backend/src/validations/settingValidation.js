const Joi = require('joi');
const { SETTING_KEYS } = require('../constants/billing');
const { daySchema } = require('./dates');
const { emailAddress } = require('./emailValidation');
const { niu, rccm } = require('./legalIds');

const keyParam = Joi.object({
  key: Joi.string()
    .valid(...SETTING_KEYS)
    .required()
    .messages({ 'any.only': 'Paramètre inconnu.', 'any.required': 'Paramètre inconnu.' }),
});

// La valeur dépend de la clé : elle est vérifiée par settingsService avec VALUE_SCHEMAS.
const body = Joi.object({
  value: Joi.object().required().messages({
    'object.base': 'La valeur du paramètre est invalide.',
    'any.required': 'La valeur du paramètre est requise.',
  }),
  effective_from: daySchema("La date d'effet").required(),
});

const VAT_MESSAGE = 'Le taux de TVA doit être compris entre 0 % et 100 %.';
const ADDITIONAL_MESSAGE = 'Les centimes additionnels doivent être compris entre 0 % et 100 %.';
const DAYS_MESSAGE = 'Chaque seuil d’alerte doit être un nombre entier de jours entre 1 et 365.';

const days = () =>
  Joi.number().integer().min(1).max(365).required().messages({
    'number.base': DAYS_MESSAGE,
    'number.integer': DAYS_MESSAGE,
    'number.min': DAYS_MESSAGE,
    'number.max': DAYS_MESSAGE,
    'any.required': DAYS_MESSAGE,
  });

const optionalText = (max, label) =>
  Joi.string().trim().max(max).allow('', null).messages({ 'string.max': `${label} ne doit pas dépasser ${max} caractères.` });

// Libellés obligatoires, tous féminins (raison sociale, adresse, ville) : « … est requise. »
const requiredText = (max, label) =>
  Joi.string().trim().min(2).max(max).required().messages({
    'string.empty': `${label} est requise.`,
    'string.min': `${label} doit contenir au moins 2 caractères.`,
    'string.max': `${label} ne doit pas dépasser ${max} caractères.`,
    'any.required': `${label} est requise.`,
  });

// Taux en points de base (17,5 % = 1750) et centimes additionnels en % du taux : calcul en entiers (billingMath).
const VALUE_SCHEMAS = Object.freeze({
  vat: Joi.object({
    base_rate_bp: Joi.number().integer().min(0).max(10000).required().messages({
      'number.base': VAT_MESSAGE,
      'number.integer': VAT_MESSAGE,
      'number.min': VAT_MESSAGE,
      'number.max': VAT_MESSAGE,
      'any.required': VAT_MESSAGE,
    }),
    additional_pct: Joi.number().integer().min(0).max(100).required().messages({
      'number.base': ADDITIONAL_MESSAGE,
      'number.integer': ADDITIONAL_MESSAGE,
      'number.min': ADDITIONAL_MESSAGE,
      'number.max': ADDITIONAL_MESSAGE,
      'any.required': ADDITIONAL_MESSAGE,
    }),
  }),
  alert_thresholds: Joi.object({
    unpaid_days: days(),
    missing_receipt_days: days(),
    caution_days: days(),
  }),
  // Mentions de l'en-tête des factures. is_example n'est jamais reçu du client : le serveur le pose.
  legal_identity: Joi.object({
    company_name: requiredText(150, 'La raison sociale'),
    legal_form: optionalText(30, 'La forme juridique'),
    niu: niu().required(),
    rccm: rccm().required(),
    address: requiredText(255, "L'adresse"),
    city: requiredText(100, 'La ville'),
    phone: optionalText(30, 'Le téléphone'),
    email: emailAddress().allow('', null),
    bank_name: optionalText(100, 'La banque'),
    bank_account: optionalText(50, 'Le numéro de compte bancaire'),
    invoice_footer: optionalText(500, 'La mention de pied de facture'),
  }),
  billing_start_date: Joi.object({
    date: daySchema('La date de démarrage').required(),
  }),
});

module.exports = { keyParam, body, VALUE_SCHEMAS };
