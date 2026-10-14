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

// Clé PostgreSQL integer : au-delà, la base lèverait une erreur.
const INT_MAX = 2147483647;

// Pagination : sans valeur par défaut ici, chaque ressource choisit la sienne (10 lignes,
// 100 au maximum) ou laisse le paramètre absent.
const pageNumber = Joi.number().integer().min(1).messages({
  'number.base': 'La page doit être un entier supérieur ou égal à 1.',
  'number.integer': 'La page doit être un entier supérieur ou égal à 1.',
  'number.min': 'La page doit être un entier supérieur ou égal à 1.',
});
const pageSize = Joi.number().integer().min(1).max(100).messages({
  'number.base': 'Le nombre de lignes par page doit être compris entre 1 et 100.',
  'number.integer': 'Le nombre de lignes par page doit être compris entre 1 et 100.',
  'number.min': 'Le nombre de lignes par page doit être compris entre 1 et 100.',
  'number.max': 'Le nombre de lignes par page doit être compris entre 1 et 100.',
});

// Note facultative, conservée dans le journal d'audit avec l'affectation.
const reason = Joi.string().trim().max(500).empty('').messages({
  'string.base': 'La note doit être une chaîne de caractères.',
  'string.max': 'La note ne doit pas dépasser {#limit} caractères.',
});

module.exports = { idParamSchema, INT_MAX, pageNumber, pageSize, reason };
