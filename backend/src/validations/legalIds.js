const Joi = require('joi');

// Identifiants légaux camerounais, partagés par les clients, les tiers et l'identité de FORTRANS.
// NIU : 14 lettres et chiffres (espaces de saisie retirés, majuscules), comme la contrainte en base.
const NIU_MESSAGE = 'Le NIU doit contenir 14 caractères (lettres et chiffres).';

const niu = () =>
  Joi.string()
    .replace(/\s+/g, '')
    .uppercase()
    .pattern(/^[A-Z0-9]{14}$/)
    .messages({
      'string.base': NIU_MESSAGE,
      'string.empty': 'Le NIU est requis.',
      'string.pattern.base': NIU_MESSAGE,
      'any.required': 'Le NIU est requis.',
    });

const rccm = () =>
  Joi.string()
    .trim()
    .uppercase()
    .max(40)
    .messages({
      'string.empty': 'Le RCCM est requis.',
      'string.max': 'Le RCCM ne doit pas dépasser 40 caractères.',
      'any.required': 'Le RCCM est requis.',
    });

const cniNumber = () =>
  Joi.string().trim().uppercase().max(20).messages({
    'string.max': 'Le numéro de CNI ne doit pas dépasser 20 caractères.',
  });

module.exports = { niu, rccm, cniNumber, NIU_MESSAGE };
