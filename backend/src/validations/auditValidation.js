const Joi = require('joi');
const { daySchema } = require('./dates');

// Journées interprétées à l'heure de Douala par le model.
const list = Joi.object({
  user_id: Joi.number().integer().positive(),
  action: Joi.string().max(64),
  resource: Joi.string().max(64),
  resource_id: Joi.string().max(64),
  from: daySchema('La date de début'),
  to: daySchema('La date de fin'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(200).default(50),
});

module.exports = { list };
