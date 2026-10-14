const Joi = require('joi');
const { normalizePlateNumber } = require('../utils/plateNumber');
const { VEHICLE_TYPES, VEHICLE_STATUSES, DEFAULT_VEHICLE_STATUS, VEHICLE_YEAR_MIN, maxVehicleYear } = require('../constants/vehicles');

// Clé PostgreSQL integer : au-delà, la base lèverait une erreur.
const INT_MAX = 2147483647;

// « a, b ou c » pour les messages d'erreur.
const listing = (values) => `${values.slice(0, -1).join(', ')} ou ${values[values.length - 1]}`;

const driverId = Joi.number().integer().positive().max(INT_MAX).messages({
  'number.base': 'Le chauffeur doit être désigné par un identifiant valide.',
  'number.integer': 'Le chauffeur doit être désigné par un identifiant valide.',
  'number.positive': 'Le chauffeur doit être désigné par un identifiant valide.',
  'number.max': 'Le chauffeur doit être désigné par un identifiant valide.',
  'any.required': 'Le chauffeur est requis.',
});

const typeField = Joi.string()
  .valid(...VEHICLE_TYPES)
  .messages({ 'any.only': `Le type de véhicule doit être ${listing(VEHICLE_TYPES)}.`, 'any.required': 'Le type de véhicule est requis.' });

const statusField = Joi.string()
  .valid(...VEHICLE_STATUSES)
  .messages({ 'any.only': `Le statut doit être ${listing(VEHICLE_STATUSES)}.` });

// Champs communs à la création et à la modification. Le modèle refait ces contrôles
// (l'import Excel l'appelle sans Joi) ; l'unicité de la plaque et le chauffeur libre y sont vérifiés (409).
const fields = {
  // Normalisée avant les contrôles de longueur et de format : « trsr lt-0018 » → TRSRLT0018.
  plate_number: Joi.string()
    .trim()
    .custom((value) => normalizePlateNumber(value))
    .pattern(/^[A-Z0-9]+$/)
    .min(4)
    .max(50)
    .messages({
      'string.base': "L'immatriculation doit être une chaîne de caractères.",
      'string.empty': "L'immatriculation est requise.",
      'string.pattern.base': "L'immatriculation ne doit contenir que des lettres et des chiffres (espaces et tirets acceptés).",
      'string.min': "L'immatriculation doit contenir au moins {#limit} lettres ou chiffres.",
      'string.max': "L'immatriculation ne doit pas dépasser {#limit} caractères.",
      'any.required': "L'immatriculation est requise.",
    }),
  type: typeField,
  status: statusField,
  brand: Joi.string().trim().max(100).allow('', null).messages({
    'string.max': 'La marque ne doit pas dépasser {#limit} caractères.',
  }),
  model: Joi.string().trim().max(100).allow('', null).messages({
    'string.max': 'Le modèle ne doit pas dépasser {#limit} caractères.',
  }),
  // Borne haute calculée à chaque requête : le millésime de l'an prochain (heure de Douala).
  year: Joi.number()
    .integer()
    .custom((value, helpers) => {
      const max = maxVehicleYear();
      return value < VEHICLE_YEAR_MIN || value > max ? helpers.error('number.range', { max }) : value;
    })
    .allow(null)
    .messages({
      'number.base': "L'année doit être un nombre.",
      'number.integer': "L'année doit être un nombre entier.",
      'number.range': `L'année doit être comprise entre ${VEHICLE_YEAR_MIN} et {#max}.`,
    }),
  mileage: Joi.number().integer().min(0).max(INT_MAX).allow(null).messages({
    'number.base': 'Le kilométrage doit être un nombre.',
    'number.integer': 'Le kilométrage doit être un nombre entier.',
    'number.min': 'Le kilométrage doit être positif ou nul.',
    'number.max': `Le kilométrage ne doit pas dépasser ${INT_MAX} km.`,
  }),
  driver_id: driverId.allow(null),
};

const create = Joi.object({
  ...fields,
  plate_number: fields.plate_number.required(),
  type: fields.type.required(),
  status: fields.status.default(DEFAULT_VEHICLE_STATUS),
});

// PUT partiel : au moins un champ connu (un corps vide n'atteint pas la base), sans valeur
// par défaut (un statut absent ne doit pas être réécrit). driver_id reste accepté : le modèle
// explique qu'un changement de chauffeur passe par l'affectation tracée.
const update = Joi.object(fields).min(1).messages({ 'object.min': 'Aucune modification à enregistrer.' });

const page = Joi.number().integer().min(1).default(1).messages({
  'number.base': 'La page doit être un entier supérieur ou égal à 1.',
  'number.integer': 'La page doit être un entier supérieur ou égal à 1.',
  'number.min': 'La page doit être un entier supérieur ou égal à 1.',
});
const limit = Joi.number().integer().min(1).max(100).default(10).messages({
  'number.base': 'Le nombre de lignes par page doit être compris entre 1 et 100.',
  'number.integer': 'Le nombre de lignes par page doit être compris entre 1 et 100.',
  'number.min': 'Le nombre de lignes par page doit être compris entre 1 et 100.',
  'number.max': 'Le nombre de lignes par page doit être compris entre 1 et 100.',
});

const list = Joi.object({
  type: typeField,
  status: statusField,
  driver_id: driverId,
  // true : avec chauffeur ; false : sans chauffeur.
  has_driver: Joi.boolean().messages({ 'boolean.base': 'Le filtre chauffeur doit valoir true ou false.' }),
  // Plaque (espaces et tirets ignorés), marque, modèle ou nom du chauffeur.
  search: Joi.string().trim().max(100).empty('').messages({
    'string.max': 'La recherche ne doit pas dépasser {#limit} caractères.',
  }),
  page,
  limit,
});

const missions = Joi.object({ page, limit });

// Note facultative, conservée dans le journal d'audit avec l'affectation.
const reason = Joi.string().trim().max(500).empty('').messages({
  'string.base': 'La note doit être une chaîne de caractères.',
  'string.max': 'La note ne doit pas dépasser {#limit} caractères.',
});

const assignDriver = Joi.object({
  // null = absent : « Le chauffeur est requis. » plutôt qu'une erreur de type.
  driver_id: driverId.required().empty(null),
  reason,
});

const unassignDriver = Joi.object({ reason });

module.exports = { create, update, list, missions, assignDriver, unassignDriver };
