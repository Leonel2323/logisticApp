const Joi = require('joi');

// Champs d'un booking ; booking_number n'est accepté que pour l'import Excel.
const fields = {
  // trim : « MSC » et « MSC  » ne doivent pas devenir deux compagnies.
  booking_number: Joi.string().trim().min(2).max(50).required().messages({
    'string.empty': 'Le numéro de booking est requis.',
    'string.min': 'Le numéro de booking doit contenir au moins 2 caractères.',
    'string.max': 'Le numéro de booking ne doit pas dépasser 50 caractères.',
    'any.required': 'Le numéro de booking est requis.',
  }),
  shipping_company: Joi.string().trim().min(2).max(100).required().messages({
    'string.empty': 'La compagnie maritime est requise.',
    'string.min': 'La compagnie maritime doit contenir au moins 2 caractères.',
    'string.max': 'La compagnie maritime ne doit pas dépasser 100 caractères.',
    'any.required': 'La compagnie maritime est requise.',
  }),
  // Borne : les clés primaires sont des integer PostgreSQL.
  client_id: Joi.number().integer().positive().max(2147483647).required().messages({
    'number.base': 'Le client est requis.',
    'number.max': "L'identifiant du client est trop grand.",
    'any.required': 'Le client est requis.',
  }),
  start_date: Joi.date().iso().required().messages({
    'date.base': 'La date de début doit être une date valide.',
    'any.required': 'La date de début est requise.',
  }),
  // Comparée à start_date seulement si elle est envoyée avec ; sinon (modification
  // partielle) bookingModel la compare à la date de début enregistrée.
  end_date: Joi.date()
    .iso()
    .allow(null)
    .when('start_date', { is: Joi.exist(), then: Joi.date().min(Joi.ref('start_date')) })
    .messages({
      'date.base': 'La date de fin doit être une date valide.',
      'date.format': 'La date de fin doit être une date valide.',
      'date.min': 'La date de fin doit être postérieure ou égale à la date de début.',
    }),
  // Calculé par bookingModel (conteneurs + dates) : jamais saisi.
  status: Joi.any().forbidden().messages({
    'any.unknown': 'Le statut est calculé automatiquement à partir des conteneurs et des dates.',
  }),
};

// Import Excel : le booking garde le numéro du fichier.
const importCreate = Joi.object(fields);

// API (application) : le numéro est attribué par bookingModel (BK0001, BK0002…).
const create = Joi.object({
  ...fields,
  booking_number: Joi.any().forbidden().messages({
    'any.unknown': 'Le numéro de booking est attribué automatiquement.',
  }),
});

// Modification : le numéro reste corrigeable par l'API (ex. coquille d'un numéro
// importé), unicité vérifiée par bookingModel ; l'interface ne le propose pas.
const update = importCreate.fork(
  ['booking_number', 'shipping_company', 'client_id', 'start_date'],
  (field) => field.optional()
)
  .min(1)
  .messages({ 'object.min': 'Aucune modification fournie.' });

const list = Joi.object({
  status: Joi.string().valid('en_cours', 'cloture', 'retard'),
  shipping_company: Joi.string().min(1).max(100),
  client_id: Joi.number().integer().positive().max(2147483647),
  search: Joi.string().min(1).max(100),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

module.exports = { create, importCreate, update, list };
