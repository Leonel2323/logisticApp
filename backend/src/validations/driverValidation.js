const Joi = require('joi');
const { normalizePermitNumber } = require('../utils/permitNumber');
const { DRIVER_STATUSES, PERMIT_CATEGORIES, PERMIT_NUMBER_PATTERN, EXPIRY_ALERT_MAX_DAYS, EXPIRY_WARNING_DAYS, isRealDate } = require('../constants/drivers');
const { INT_MAX, pageNumber, pageSize, reason } = require('./commonValidation');

// Saisie brute (espaces, tirets, indicatif…) : driverModel la convertit au format
// international E.164 et refuse un numéro invalide.
const PHONE_INPUT_MAX = 30;

// « a, b ou c » pour les messages d'erreur.
const listing = (values) => `${values.slice(0, -1).join(', ')} ou ${values[values.length - 1]}`;

const vehicleId = Joi.number().integer().positive().max(INT_MAX).messages({
  'number.base': 'Le véhicule doit être désigné par un identifiant valide.',
  'number.integer': 'Le véhicule doit être désigné par un identifiant valide.',
  'number.positive': 'Le véhicule doit être désigné par un identifiant valide.',
  'number.max': 'Le véhicule doit être désigné par un identifiant valide.',
  'any.required': 'Le véhicule est requis.',
});

const statusField = Joi.string()
  .valid(...DRIVER_STATUSES)
  .messages({ 'any.only': `Le statut doit être ${listing(DRIVER_STATUSES)}.` });

const categoryField = Joi.string()
  .trim()
  .uppercase()
  .valid(...PERMIT_CATEGORIES)
  .messages({
    'any.only': `La catégorie du permis doit être ${listing(PERMIT_CATEGORIES)}.`,
    'string.base': 'La catégorie du permis doit être une lettre.',
    'string.empty': 'La catégorie du permis est requise.',
    'any.required': 'La catégorie du permis est requise.',
  });

const name = (label, article) =>
  Joi.string()
    .trim()
    .min(2)
    .max(100)
    .messages({
      'string.base': `${label} doit être une chaîne de caractères.`,
      'string.empty': `${label} ne doit pas être vide.`,
      'string.min': `${label} doit contenir au moins {#limit} caractères.`,
      'string.max': `${label} ne doit pas dépasser {#limit} caractères.`,
      'any.required': `${label} est ${article}.`,
    });

// Champs communs à la création et à la modification. Le modèle refait ces contrôles
// (un import l'appellerait sans Joi) et juge ce qui dépend du jour (permis échu) ou de la
// base (numéro de permis déjà pris : 409).
const fields = {
  first_name: name('Le prénom', 'requis'),
  last_name: name('Le nom', 'requis'),
  phone: Joi.string().trim().max(PHONE_INPUT_MAX).allow('', null).messages({
    'string.max': `Le numéro de téléphone ne doit pas dépasser ${PHONE_INPUT_MAX} caractères.`,
  }),
  email: Joi.string().trim().max(255).email().allow('', null).messages({
    'string.email': "L'adresse e-mail n'est pas valide.",
    'string.max': "L'adresse e-mail ne doit pas dépasser {#limit} caractères.",
  }),
  // Normalisé avant les contrôles : « cm-pl 000001 » → CM-PL000001.
  permit_number: Joi.string()
    .trim()
    .custom((value) => normalizePermitNumber(value))
    .pattern(PERMIT_NUMBER_PATTERN)
    .messages({
      'string.base': 'Le numéro de permis doit être une chaîne de caractères.',
      'string.empty': 'Le numéro de permis est requis.',
      'string.pattern.base':
        'Le numéro de permis doit contenir 3 à 50 caractères : lettres, chiffres, « / » ou « - » (ex. CM-PL-000001).',
      'any.required': 'Le numéro de permis est requis.',
    }),
  permit_category: categoryField,
  // Reste le texte AAAA-MM-JJ (jamais un objet Date : le fuseau décalerait le jour).
  permit_expiry: Joi.string()
    .trim()
    .custom((value, helpers) => (isRealDate(value) ? value : helpers.error('date.format')))
    .messages({
      'string.base': "La date d'expiration du permis doit être au format AAAA-MM-JJ.",
      'string.empty': "La date d'expiration du permis est requise.",
      'date.format': "La date d'expiration du permis doit être une date valide au format AAAA-MM-JJ.",
      'any.required': "La date d'expiration du permis est requise.",
    }),
  status: statusField,
};

// Le permis est obligatoire pour un nouveau chauffeur ; les chauffeurs existants sans permis
// restent modifiables (le modèle interdit seulement d'effacer un permis renseigné).
const create = Joi.object({
  ...fields,
  first_name: fields.first_name.required(),
  last_name: fields.last_name.required(),
  permit_number: fields.permit_number.required(),
  permit_category: fields.permit_category.required(),
  permit_expiry: fields.permit_expiry.required(),
});

// PUT partiel : au moins un champ connu (un corps vide n'atteint pas la base), sans valeur
// par défaut (un statut absent ne doit pas être réécrit).
const update = Joi.object(fields).min(1).messages({ 'object.min': 'Aucune modification à enregistrer.' });

// Aucune valeur par défaut : sans paramètre, GET /drivers garde la liste complète (sélecteurs).
const list = Joi.object({
  status: statusField,
  permit_category: categoryField,
  permit_status: Joi.string()
    .valid('expired', 'expiring', 'valid', 'none')
    .messages({ 'any.only': "L'état du permis doit être expired, expiring, valid ou none." }),
  // true : avec véhicule ; false : sans véhicule.
  has_vehicle: Joi.boolean().messages({ 'boolean.base': 'Le filtre véhicule doit valoir true ou false.' }),
  // Prénom, nom, e-mail, numéro de permis ou chiffres du téléphone.
  search: Joi.string().trim().max(100).empty('').messages({
    'string.max': 'La recherche ne doit pas dépasser {#limit} caractères.',
  }),
  page: pageNumber,
  limit: pageSize,
});

const missions = Joi.object({ page: pageNumber.default(1), limit: pageSize.default(10) });

const expiring = Joi.object({
  days: Joi.number().integer().min(1).max(EXPIRY_ALERT_MAX_DAYS).default(EXPIRY_WARNING_DAYS).messages({
    'number.base': `Le délai doit être un nombre entier de jours compris entre 1 et ${EXPIRY_ALERT_MAX_DAYS}.`,
    'number.integer': `Le délai doit être un nombre entier de jours compris entre 1 et ${EXPIRY_ALERT_MAX_DAYS}.`,
    'number.min': `Le délai doit être un nombre entier de jours compris entre 1 et ${EXPIRY_ALERT_MAX_DAYS}.`,
    'number.max': `Le délai doit être un nombre entier de jours compris entre 1 et ${EXPIRY_ALERT_MAX_DAYS}.`,
  }),
});

const assignVehicle = Joi.object({
  // null = absent : « Le véhicule est requis. » plutôt qu'une erreur de type.
  vehicle_id: vehicleId.required().empty(null),
  reason,
});

const unassignVehicle = Joi.object({ reason });

module.exports = { create, update, list, missions, expiring, assignVehicle, unassignVehicle };
