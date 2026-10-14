const Joi = require('joi');
const { normalizeContainerNumber } = require('../utils/containerNumber');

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
  type: Joi.string().valid('40FT', '20FT', '10FT').required().messages({
    'any.only': 'Le type doit être 40FT, 20FT ou 10FT.',
    'any.required': 'Le type est requis.',
  }),
  state: Joi.string().valid('PLEIN', 'VIDE').required().messages({
    'any.only': "L'état doit être PLEIN ou VIDE.",
    'any.required': "L'état est requis.",
  }),
  merchandise: Joi.string().max(255).allow('', null),
  booking_id: Joi.number().integer().positive().required().messages({
    'number.base': 'Le booking est requis.',
    'any.required': 'Le booking est requis.',
  }),
  client_id: Joi.number().integer().positive().allow(null),
  arrival_datetime: Joi.date().iso().allow(null).messages({
    'date.base': "La date d'arrivée doit être une date valide.",
    'date.format': "La date d'arrivée doit être au format ISO 8601.",
  }),
});

// PUT partiel : au moins un champ connu (un corps vide n'atteint pas la base).
const update = create
  .fork(['container_number', 'type', 'state', 'booking_id'], (field) => field.optional())
  .min(1)
  .messages({ 'object.min': 'Aucune modification à enregistrer.' });

const list = Joi.object({
  type: Joi.string().valid('40FT', '20FT', '10FT'),
  state: Joi.string().valid('PLEIN', 'VIDE'),
  booking_id: Joi.number().integer().positive(),
  client_id: Joi.number().integer().positive(),
  is_processed: Joi.boolean(),
  // Numéro de conteneur, marchandise ou numéro de booking.
  search: Joi.string().trim().min(1).max(100),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

const markProcessed = Joi.object({
  vehicle_id: Joi.number().integer().positive().allow(null),
  driver_id: Joi.number().integer().positive().allow(null),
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

module.exports = { create, update, list, markProcessed, cancelProcessing };
