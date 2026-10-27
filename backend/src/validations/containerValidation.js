const Joi = require('joi');
const { normalizeContainerNumber } = require('../utils/containerNumber');
const { CONTAINER_TYPES, CONTAINER_STATES, CONTAINER_STATUSES, CONTAINER_CATEGORIES, MOVEMENT_TYPES } = require('../constants/containers');
const { INT_MAX } = require('./commonValidation');

// « a, b ou c » pour les messages d'erreur.
const listing = (values) => `${values.slice(0, -1).join(', ')} ou ${values[values.length - 1]}`;

const create = Joi.object({
  // Normalisé avant les contrôles de longueur et de format : « mscu 123456-7 » → MSCU1234567.
  container_number: Joi.string()
    .trim()
    .custom((value) => normalizeContainerNumber(value))
    .pattern(/^[A-Z0-9]+$/)
    .min(4)
    .max(50)
    .required()
    .messages({
      'string.pattern.base': 'Le numéro de conteneur doit être alphanumérique.',
      'string.min': 'Le numéro de conteneur doit contenir au moins {#limit} caractères.',
      'string.max': 'Le numéro de conteneur ne doit pas dépasser {#limit} caractères.',
      'string.empty': 'Le numéro de conteneur est requis.',
      'any.required': 'Le numéro de conteneur est requis.',
    }),
  type: Joi.string()
    .valid(...CONTAINER_TYPES)
    .required()
    .messages({
      'any.only': `Le type doit être ${listing(CONTAINER_TYPES)}.`,
      'any.required': 'Le type est requis.',
    }),
  state: Joi.string()
    .valid(...CONTAINER_STATES)
    .required()
    .messages({
      'any.only': `L'état doit être ${listing(CONTAINER_STATES)}.`,
      'any.required': "L'état est requis.",
    }),
  // Facultative : la base applique « standard ».
  category: Joi.string()
    .valid(...CONTAINER_CATEGORIES)
    .messages({ 'any.only': `La catégorie doit être ${listing(CONTAINER_CATEGORIES)}.` }),
  merchandise: Joi.string().max(255).allow('', null),
  booking_id: Joi.number().integer().positive().required().messages({
    'number.base': 'Le booking est requis.',
    'any.required': 'Le booking est requis.',
  }),
  // Expéditeur : facultatif, par défaut le client du booking.
  client_id: Joi.number().integer().positive().max(INT_MAX).allow(null).messages({
    'number.base': "L'identifiant du client expéditeur doit être un nombre.",
    'number.max': "L'identifiant du client expéditeur est trop grand.",
  }),
  // Destinataire : client à qui la marchandise est destinée, facultatif.
  consignee_client_id: Joi.number().integer().positive().max(INT_MAX).allow(null).messages({
    'number.base': "L'identifiant du client destinataire doit être un nombre.",
    'number.max': "L'identifiant du client destinataire est trop grand.",
  }),
  arrival_datetime: Joi.date().iso().allow(null).messages({
    'date.base': "La date d'arrivée doit être une date valide.",
    'date.format': "La date d'arrivée doit être au format ISO 8601.",
  }),
});

// PUT partiel : au moins un champ connu (un corps vide n'atteint pas la base). L'arrivée est
// enregistrée avec le conteneur (mouvement IN, historique en ajout seul) : elle ne se modifie plus.
const update = create
  .fork(['container_number', 'type', 'state', 'booking_id'], (field) => field.optional())
  .fork(['arrival_datetime'], () =>
    Joi.any().forbidden().messages({ 'any.unknown': "L'arrivée est enregistrée avec le conteneur : elle ne peut plus être modifiée." })
  )
  .min(1)
  .messages({ 'object.min': 'Aucune modification à enregistrer.' });

const list = Joi.object({
  type: Joi.string().valid(...CONTAINER_TYPES),
  state: Joi.string().valid(...CONTAINER_STATES),
  // Cycle de vie : en attente (sur le parc), en cours (sorti, non traité), traité.
  status: Joi.string().valid(...CONTAINER_STATUSES),
  // Dernier mouvement : IN (sur le parc) ou OUT (sorti).
  movement: Joi.string().valid(...MOVEMENT_TYPES),
  category: Joi.string().valid(...CONTAINER_CATEGORIES),
  booking_id: Joi.number().integer().positive(),
  client_id: Joi.number().integer().positive(),
  is_processed: Joi.boolean(),
  // Numéro de conteneur, marchandise ou numéro de booking.
  search: Joi.string().trim().min(1).max(100),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

// Annulation d'un traitement : le motif est obligatoire (journal d'audit, mouvement annulé).
const cancelProcessing = Joi.object({
  reason: Joi.string().trim().min(3).max(500).required().messages({
    'string.base': "Le motif de l'annulation doit être une chaîne de caractères.",
    'string.empty': "Le motif de l'annulation est requis.",
    'string.min': "Le motif de l'annulation doit contenir au moins {#limit} caractères.",
    'string.max': "Le motif de l'annulation ne doit pas dépasser {#limit} caractères.",
    'any.required': "Le motif de l'annulation est requis.",
  }),
});

// Rapport d'un mouvement : le conteneur et le mouvement, entiers positifs (au-delà d'un integer
// PostgreSQL, la base lèverait une erreur).
const positiveKey = (label) =>
  Joi.number()
    .integer()
    .positive()
    .max(INT_MAX)
    .required()
    .messages({
      'number.base': `${label} doit être un nombre.`,
      'number.integer': `${label} doit être un entier.`,
      'number.positive': `${label} doit être un entier positif.`,
      'number.max': `${label} est trop grand.`,
      'any.required': `${label} est requis.`,
    });
const movementParams = Joi.object({
  id: positiveKey("L'identifiant du conteneur"),
  movementId: positiveKey("L'identifiant du mouvement"),
});

module.exports = { create, update, list, cancelProcessing, movementParams };
