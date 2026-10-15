const Joi = require('joi');
const { INT_MAX, pageNumber, pageSize } = require('./commonValidation');
const { daySchema } = require('./dates');
const {
  FUEL_MAX_LITERS,
  FUEL_MAX_AMOUNT,
  FUEL_MAX_MILEAGE,
  FUEL_STATION_MAX_LENGTH,
  VEHICLE_HISTORY_MONTHS,
} = require('../constants/fuel');

// Mêmes règles que le modèle (qui les refait : il reste sûr appelé sans Joi) ; le véhicule
// existant (404) et le kilométrage cohérent avec l'historique (409) y sont vérifiés.

const fr = (value) => new Intl.NumberFormat('fr-FR').format(value);

const VEHICLE_ID_INVALID = 'Le véhicule doit être désigné par un identifiant valide.';
const vehicleId = Joi.number().integer().positive().max(INT_MAX).messages({
  'number.base': VEHICLE_ID_INVALID,
  'number.integer': VEHICLE_ID_INVALID,
  'number.positive': VEHICLE_ID_INVALID,
  'number.max': VEHICLE_ID_INVALID,
  'number.unsafe': VEHICLE_ID_INVALID,
  'any.required': 'Le véhicule est requis.',
});

// Au plus 2 décimales (numeric(…, 2)). Joi.precision() arrondirait en silence : une dépense
// ne s'arrondit pas, on refuse avec un message.
const twoDecimals = (value, helpers) =>
  Math.abs(Math.round(value * 100) - value * 100) > 1e-6 ? helpers.error('number.decimals') : value;

const MILEAGE_INVALID = 'Le kilométrage doit être un nombre entier positif ou nul.';

const fields = {
  vehicle_id: vehicleId,
  quantity_liters: Joi.number()
    .greater(0)
    .max(FUEL_MAX_LITERS)
    .custom(twoDecimals)
    .messages({
      'number.base': 'La quantité doit être un nombre de litres.',
      'number.greater': 'La quantité doit être supérieure à 0 litre.',
      'number.max': `La quantité ne peut pas dépasser ${fr(FUEL_MAX_LITERS)} litres par transaction.`,
      'number.decimals': 'La quantité accepte au plus 2 décimales.',
      'any.required': 'La quantité (en litres) est requise.',
    }),
  amount: Joi.number()
    .greater(0)
    .max(FUEL_MAX_AMOUNT)
    .custom(twoDecimals)
    .messages({
      'number.base': 'Le montant doit être un nombre.',
      'number.greater': 'Le montant doit être supérieur à 0 FCFA.',
      'number.max': 'Le montant est trop élevé.',
      'number.unsafe': 'Le montant est trop élevé.',
      'number.decimals': 'Le montant accepte au plus 2 décimales.',
      'any.required': 'Le montant est requis.',
    }),
  mileage: Joi.number()
    .integer()
    .min(0)
    .max(FUEL_MAX_MILEAGE)
    .messages({
      'number.base': MILEAGE_INVALID,
      'number.integer': MILEAGE_INVALID,
      'number.min': MILEAGE_INVALID,
      'number.max': `Le kilométrage ne peut pas dépasser ${fr(FUEL_MAX_MILEAGE)} km.`,
      'any.required': 'Le kilométrage est requis : il sert au calcul du coût au kilomètre et de la consommation.',
    }),
  // Vide ou null : aucune station (le modèle enregistre null) ; en modification, efface la station.
  station: Joi.string()
    .trim()
    .max(FUEL_STATION_MAX_LENGTH)
    .allow('', null)
    .messages({
      'string.base': 'La station doit être un texte.',
      'string.max': `La station ne doit pas dépasser ${FUEL_STATION_MAX_LENGTH} caractères.`,
    }),
  // Jour à l'heure de Douala, gardé en texte AAAA-MM-JJ (jamais converti en instant).
  transaction_date: daySchema('La date de transaction', { notInFuture: true }),
};

// null = absent pour un champ obligatoire : « Le véhicule est requis. » plutôt qu'une erreur de type.
const required = (schema) => schema.empty(null).required();

const create = Joi.object({
  vehicle_id: required(fields.vehicle_id),
  quantity_liters: required(fields.quantity_liters),
  amount: required(fields.amount),
  mileage: required(fields.mileage),
  station: fields.station,
  transaction_date: required(fields.transaction_date),
});

// PUT partiel : au moins un champ connu (un corps vide n'atteint pas la base), sans valeur
// par défaut (un champ absent n'est jamais réécrit).
const update = Joi.object(fields).min(1).messages({ 'object.min': 'Aucune modification à enregistrer.' });

// Filtres de la liste, des KPIs et des anomalies. Dates de filtre : le futur est permis
// (une période peut se terminer après aujourd'hui).
const filters = {
  vehicle_id: vehicleId,
  station: Joi.string().trim().max(FUEL_STATION_MAX_LENGTH).empty('').messages({
    'string.max': `La station ne doit pas dépasser ${FUEL_STATION_MAX_LENGTH} caractères.`,
  }),
  date_from: daySchema('La date de début'),
  date_to: daySchema('La date de fin'),
  // Station ou plaque (espaces et tirets ignorés).
  search: Joi.string().trim().max(100).empty('').messages({
    'string.max': 'La recherche ne doit pas dépasser {#limit} caractères.',
  }),
};

/** Période cohérente : un seul jour est permis, une fin avant le début ne l'est pas. */
const withPeriod = (schema) =>
  schema
    .custom((value, helpers) =>
      value.date_from && value.date_to && value.date_from > value.date_to ? helpers.error('period.order') : value
    )
    .messages({ 'period.order': 'La date de début ne peut pas être postérieure à la date de fin.' });

const page = pageNumber.default(1);
const limit = pageSize.default(10);

const list = withPeriod(Joi.object({ ...filters, page, limit }));
const stats = withPeriod(Joi.object(filters));
const anomalies = withPeriod(Joi.object({ ...filters, page, limit }));
// Export CSV : les filtres de la liste, sans pagination ; suspicious = anomalies seulement.
const exportQuery = withPeriod(
  Joi.object({
    ...filters,
    suspicious: Joi.boolean().messages({ 'boolean.base': 'Le filtre « suspectes » doit valoir true ou false.' }),
  })
);

const vehicleStatsParams = Joi.object({
  vehicleId: Joi.number().integer().positive().max(INT_MAX).required().messages({
    'number.base': "L'identifiant du véhicule doit être un entier positif.",
    'number.integer': "L'identifiant du véhicule doit être un entier positif.",
    'number.positive': "L'identifiant du véhicule doit être un entier positif.",
    'number.max': "L'identifiant du véhicule est trop grand.",
    'number.unsafe': "L'identifiant du véhicule est trop grand.",
    'any.required': "L'identifiant du véhicule est requis.",
  }),
});

const MONTHS_RANGE = 'La période doit être comprise entre 1 et 24 mois.';
const vehicleStats = Joi.object({
  months: Joi.number().integer().min(1).max(24).default(VEHICLE_HISTORY_MONTHS).messages({
    'number.base': MONTHS_RANGE,
    'number.integer': MONTHS_RANGE,
    'number.min': MONTHS_RANGE,
    'number.max': MONTHS_RANGE,
  }),
});

module.exports = { create, update, list, stats, anomalies, exportQuery, vehicleStatsParams, vehicleStats };
