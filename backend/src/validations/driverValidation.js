const Joi = require('joi');
const { normalizePermitNumber } = require('../utils/permitNumber');
const { emailAddress } = require('./emailValidation');
const {
  DRIVER_STATUSES,
  DRIVER_STATUS_REASONS,
  AUTO_STATUS_REASON,
  REASONS_REQUIRING_NOTE,
  STATUS_NOTE_MIN,
  STATUS_NOTE_MAX,
  PERMIT_CATEGORIES,
  PERMIT_NUMBER_PATTERN,
  EXPIRY_ALERT_MAX_DAYS,
  EXPIRY_WARNING_DAYS,
  isRealDate,
} = require('../constants/drivers');
const { REASON_LABELS } = require('../utils/driverEligibility');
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
  email: emailAddress().allow('', null),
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
// restent modifiables (le modèle interdit seulement d'effacer un permis renseigné). Un nouveau
// chauffeur est en service : une mise hors service garde son motif (route /deactivate).
const create = Joi.object({
  ...fields,
  status: Joi.string()
    .custom((value, helpers) => {
      if (value === 'inactif') return helpers.error('status.outOfService');
      return DRIVER_STATUSES.includes(value) ? value : helpers.error('status.unknown');
    })
    .messages({
      'status.outOfService': 'Un nouveau chauffeur est enregistré en service : mettez-le hors service ensuite depuis sa fiche, avec un motif.',
      'status.unknown': `Le statut doit être ${listing(DRIVER_STATUSES)}.`,
    }),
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
const FILTER_REASONS = [...DRIVER_STATUS_REASONS, AUTO_STATUS_REASON];

const list = Joi.object({
  // Statut réel : « inactif » compte aussi les permis échus.
  status: statusField,
  status_reason: Joi.string()
    .valid(...FILTER_REASONS)
    .messages({ 'any.only': `Le motif doit être ${listing(FILTER_REASONS)}.` }),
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

// Mise hors service : motif choisi (jamais « permis expiré », constaté automatiquement), précision
// (obligatoire pour « Autre »), retour prévu facultatif. Le modèle juge la date (jour de Douala).
const NOTE_FOR_OTHER = `Précisez le motif « Autre » (${STATUS_NOTE_MIN} caractères au moins).`;
const deactivate = Joi.object({
  reason: Joi.string()
    .trim()
    .empty('')
    .valid(...DRIVER_STATUS_REASONS)
    .required()
    .messages({
      'any.required': 'Le motif est obligatoire.',
      'string.empty': 'Le motif est obligatoire.',
      'string.base': 'Le motif est obligatoire.',
      'any.only': `Motif invalide : ${listing(DRIVER_STATUS_REASONS.map((value) => REASON_LABELS[value]))}.`,
    }),
  note: Joi.string()
    .trim()
    .max(STATUS_NOTE_MAX)
    .empty(['', null])
    // .required() : sans motif, la condition ne vaut pas (Joi l'accepterait sinon pour une valeur absente).
    .when('reason', { is: Joi.valid(...REASONS_REQUIRING_NOTE).required(), then: Joi.string().min(STATUS_NOTE_MIN).required() })
    .messages({
      'string.base': 'La précision doit être un texte.',
      'string.max': `La précision ne doit pas dépasser ${STATUS_NOTE_MAX} caractères.`,
      'string.min': NOTE_FOR_OTHER,
      'any.required': NOTE_FOR_OTHER,
    }),
  until: Joi.string()
    .trim()
    .empty(['', null])
    .custom((value, helpers) => (isRealDate(value) ? value : helpers.error('date.format')))
    .messages({
      'string.base': 'La date de retour prévu doit être une date valide au format AAAA-MM-JJ.',
      'date.format': 'La date de retour prévu doit être une date valide au format AAAA-MM-JJ.',
    }),
  // Le chauffeur conduit un véhicule : il en est retiré dans la même opération.
  release_vehicle: Joi.boolean().default(false).messages({ 'boolean.base': 'Le retrait du véhicule doit valoir oui ou non.' }),
});

// Remise en service : rien à saisir (le serveur vérifie le permis).
const reactivate = Joi.object({});

module.exports = { create, update, list, missions, expiring, assignVehicle, unassignVehicle, deactivate, reactivate };
