const Joi = require('joi');
const { PLANNED_QUANTITY_MAX, BOOKING_NUMBER_PATTERN, BOOKING_STATUSES } = require('../constants/bookings');

// Champs d'un booking, tels que l'import Excel les accepte (fichiers anciens : sans date de
// fin ni nombre de conteneurs prévus). L'application est plus stricte (create, update).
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
  // Nombre de conteneurs prévus par la réservation (QTE_BK) ; absent des anciens fichiers.
  planned_quantity: Joi.number().integer().min(1).max(PLANNED_QUANTITY_MAX).messages({
    'number.base': 'Le nombre de conteneurs prévus doit être un nombre entier.',
    'number.integer': 'Le nombre de conteneurs prévus doit être un nombre entier.',
    'number.min': `Le nombre de conteneurs prévus doit être compris entre 1 et ${PLANNED_QUANTITY_MAX}.`,
    'number.max': `Le nombre de conteneurs prévus doit être compris entre 1 et ${PLANNED_QUANTITY_MAX}.`,
    'any.required': 'Le nombre de conteneurs prévus est requis.',
  }),
  // Auteur : le compte connecté, posé par le serveur.
  created_by: Joi.any().forbidden().messages({ 'any.unknown': "L'auteur du booking est enregistré automatiquement." }),
  // Calculé par bookingModel (conteneurs + dates) : jamais saisi.
  status: Joi.any().forbidden().messages({
    'any.unknown': 'Le statut est calculé automatiquement à partir des conteneurs et des dates.',
  }),
};

// Import Excel : le booking garde le numéro du fichier.
const importCreate = Joi.object(fields);

// Application : numéro saisi par l'utilisateur (jamais attribué automatiquement), tel
// qu'imprimé par la compagnie, en majuscules.
const bookingNumber = fields.booking_number
  .uppercase()
  .pattern(BOOKING_NUMBER_PATTERN)
  .messages({ 'string.pattern.base': 'Le numéro de booking ne peut contenir que des lettres, des chiffres, « - » et « / ».' });

// Validation définitive : date de fin et nombre de conteneurs prévus obligatoires (un
// brouillon peut s'en passer, cf. draftValidation). Les bookings anciens sans date de fin
// restent modifiables, mais on ne retire jamais une date de fin.
const endDate = fields.end_date.invalid(null).messages({
  'any.invalid': 'La date de fin est requise.',
  'any.required': 'La date de fin est requise.',
});

const create = Joi.object({
  ...fields,
  booking_number: bookingNumber,
  end_date: endDate.required(),
  planned_quantity: fields.planned_quantity.required(),
});

// Modification partielle : le numéro reste corrigeable (coquille), unicité vérifiée par
// bookingModel.
const update = Joi.object({
  ...fields,
  booking_number: bookingNumber.optional(),
  shipping_company: fields.shipping_company.optional(),
  client_id: fields.client_id.optional(),
  start_date: fields.start_date.optional(),
  end_date: endDate,
})
  .min(1)
  .messages({ 'object.min': 'Aucune modification fournie.' });

const list = Joi.object({
  status: Joi.string().valid(...BOOKING_STATUSES),
  shipping_company: Joi.string().min(1).max(100),
  client_id: Joi.number().integer().positive().max(2147483647),
  search: Joi.string().min(1).max(100),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

module.exports = { create, importCreate, update, list };
