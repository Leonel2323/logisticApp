const Joi = require('joi');

const idParamSchema = Joi.object({
  // Les clés primaires sont des integer PostgreSQL : au-delà, la base lèverait une erreur (500).
  id: Joi.number().integer().positive().max(2147483647).required().messages({
    'number.max': "L'identifiant est trop grand.",
    'number.base': "L'identifiant doit être un nombre.",
    'number.integer': "L'identifiant doit être un entier.",
    'number.positive': "L'identifiant doit être un entier positif.",
    'any.required': "L'identifiant est requis.",
  }),
});

module.exports = { idParamSchema };
