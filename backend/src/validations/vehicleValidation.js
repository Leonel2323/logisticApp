const Joi = require('joi');
const { normalizePlateNumber } = require('../utils/plateNumber');
const { INT_MAX, pageNumber, pageSize, reason } = require('./commonValidation');
const { VEHICLE_TYPES, ALL_VEHICLE_TYPES, VEHICLE_STATUSES, VEHICLE_YEAR_MIN, maxVehicleYear } = require('../constants/vehicles');


// « a, b ou c » pour les messages d'erreur.
const listing = (values) => `${values.slice(0, -1).join(', ')} ou ${values[values.length - 1]}`;

const driverId = Joi.number().integer().positive().max(INT_MAX).messages({
  'number.base': 'Le chauffeur doit être désigné par un identifiant valide.',
  'number.integer': 'Le chauffeur doit être désigné par un identifiant valide.',
  'number.positive': 'Le chauffeur doit être désigné par un identifiant valide.',
  'number.max': 'Le chauffeur doit être désigné par un identifiant valide.',
  'any.required': 'Le chauffeur est requis.',
});

// Types que l'on peut choisir (la remorque seule est un ancien type, jamais créé ni choisi).
const TYPE_MESSAGE = 'Le type de véhicule doit être « Tracteur + semi-remorque » (TRACTEUR_SEMI) ou « Camion porteur » (PORTEUR).';
const typeField = Joi.string()
  .valid(...VEHICLE_TYPES)
  .messages({ 'any.only': TYPE_MESSAGE, 'any.required': 'Le type de véhicule est requis.' });

const statusField = Joi.string()
  .valid(...VEHICLE_STATUSES)
  .messages({ 'any.only': `Le statut doit être ${listing(VEHICLE_STATUSES)}.` });

// Le statut suit la situation réelle : il ne se saisit pas, il change par les actions
// (mission ouverte au traitement d'un conteneur, fin de mission, maintenance).
const statusForbidden = Joi.any().forbidden().messages({
  'any.unknown': 'Le statut ne se saisit pas : il change par les missions et la maintenance du véhicule.',
});

// Même règle que la plaque du tracteur : lettres et chiffres, espaces et tirets retirés.
const plate = (label) =>
  Joi.string()
    .trim()
    .custom((value) => normalizePlateNumber(value))
    .pattern(/^[A-Z0-9]+$/)
    .min(4)
    .max(50)
    .messages({
      'string.base': `${label} doit être une chaîne de caractères.`,
      'string.empty': `${label} est requise.`,
      'string.pattern.base': `${label} ne doit contenir que des lettres et des chiffres (espaces et tirets acceptés).`,
      'string.min': `${label} doit contenir au moins {#limit} lettres ou chiffres.`,
      'string.max': `${label} ne doit pas dépasser {#limit} caractères.`,
      'any.required': `${label} est requise.`,
    });

// Champs communs à la création et à la modification. Le modèle refait ces contrôles
// (l'import Excel l'appelle sans Joi) ; l'unicité de la plaque et le chauffeur libre y sont vérifiés (409).
const fields = {
  // Normalisée avant les contrôles de longueur et de format : « trsr lt-0018 » → TRSRLT0018.
  plate_number: plate("L'immatriculation"),
  // Semi-remorque d'un tracteur + semi-remorque ; null pour un camion porteur. La règle selon le
  // type (obligatoire / interdite) est vérifiée par le modèle, qui connaît l'état enregistré.
  trailer_plate_number: plate("L'immatriculation de la semi-remorque").allow(null),
  type: typeField,
  status: statusForbidden,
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

// Création : toujours « disponible » (posé par le modèle).
const create = Joi.object({
  ...fields,
  plate_number: fields.plate_number.required(),
  type: fields.type.required(),
});

// PUT partiel : au moins un champ connu (un corps vide n'atteint pas la base). driver_id reste
// accepté : le modèle explique qu'un changement de chauffeur passe par l'affectation tracée.
const update = Joi.object(fields).min(1).messages({ 'object.min': 'Aucune modification à enregistrer.' });

const page = pageNumber.default(1);
const limit = pageSize.default(10);

const list = Joi.object({
  // Filtre : les anciennes remorques restent consultables.
  type: Joi.string()
    .valid(...ALL_VEHICLE_TYPES)
    .messages({ 'any.only': `Le type de véhicule doit être ${listing(ALL_VEHICLE_TYPES)}.` }),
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

// Historique des missions : du plus récent au plus ancien (par défaut) ou dans l'ordre chronologique.
const missions = Joi.object({
  page,
  limit,
  order: Joi.string().valid('desc', 'asc').default('desc').messages({ 'any.only': "L'ordre doit être « desc » ou « asc »." }),
});

const missionId = Joi.number().integer().positive().max(INT_MAX).messages({
  'number.base': 'La mission doit être désignée par un identifiant valide.',
  'number.integer': 'La mission doit être désignée par un identifiant valide.',
  'number.positive': 'La mission doit être désignée par un identifiant valide.',
  'number.max': 'La mission doit être désignée par un identifiant valide.',
});

// Fin de mission : la mission ouverte (vérifiée si désignée), note facultative au journal.
const endMission = Joi.object({ mission_id: missionId, reason });

const startMaintenance = Joi.object({ reason });
const endMaintenance = Joi.object({ reason });

// Ancienne remorque rattachée à un tracteur + semi-remorque sans semi-remorque.
const attachToTractor = Joi.object({
  tractor_id: Joi.number().integer().positive().max(INT_MAX).required().messages({
    'number.base': 'Le tracteur doit être désigné par un identifiant valide.',
    'number.integer': 'Le tracteur doit être désigné par un identifiant valide.',
    'number.positive': 'Le tracteur doit être désigné par un identifiant valide.',
    'number.max': 'Le tracteur doit être désigné par un identifiant valide.',
    'any.required': 'Le tracteur est requis.',
  }),
  reason,
});

const assignDriver = Joi.object({
  // null = absent : « Le chauffeur est requis. » plutôt qu'une erreur de type.
  driver_id: driverId.required().empty(null),
  reason,
});

const unassignDriver = Joi.object({ reason });

module.exports = {
  create,
  update,
  list,
  missions,
  assignDriver,
  unassignDriver,
  endMission,
  startMaintenance,
  endMaintenance,
  attachToTractor,
};
