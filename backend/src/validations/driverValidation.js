const Joi = require('joi');

// Saisie brute (espaces, tirets, indicatif…) : driverModel la convertit au format
// international E.164 et refuse un numéro invalide.
const PHONE_INPUT_MAX = 30;

const create = Joi.object({
  first_name: Joi.string().min(2).max(100).required(),
  last_name: Joi.string().min(2).max(100).required(),
  phone: Joi.string().trim().max(PHONE_INPUT_MAX).allow('', null).messages({
    'string.max': `Le numéro de téléphone ne doit pas dépasser ${PHONE_INPUT_MAX} caractères.`,
  }),
  email: Joi.string().email().allow('', null),
  permit_number: Joi.string().max(50).allow('', null),
  permit_category: Joi.string().max(10).allow('', null),
  permit_expiry: Joi.date().iso().allow(null),
});

const update = create.fork(['first_name', 'last_name'], (field) => field.optional());

module.exports = { create, update };
