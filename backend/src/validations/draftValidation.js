const Joi = require('joi');
const { DRAFT_RESOURCES, DRAFT_LABEL_MAX, DRAFT_FIELDS_MAX, DRAFT_VALUE_MAX } = require('../constants/drafts');

// Brouillon : la saisie telle quelle, sans règle métier (la création reste jugée par sa route).
// Seules la forme et la taille sont bornées : champs nommés comme ceux des formulaires, valeurs
// simples (texte, nombre, case à cocher, vide).

const resource = Joi.string()
  .valid(...DRAFT_RESOURCES)
  .messages({
    'any.only': 'Formulaire inconnu.',
    'string.base': 'Formulaire inconnu.',
    'any.required': 'Le formulaire du brouillon est requis.',
  });

const label = Joi.string().trim().max(DRAFT_LABEL_MAX).empty('').messages({
  'string.base': 'Le titre du brouillon doit être un texte.',
  'string.max': `Le titre du brouillon ne doit pas dépasser ${DRAFT_LABEL_MAX} caractères.`,
});

const value = Joi.alternatives()
  .try(Joi.string().max(DRAFT_VALUE_MAX).allow(''), Joi.number(), Joi.boolean(), Joi.valid(null))
  .messages({
    'alternatives.match': `Une valeur du brouillon est trop longue (${DRAFT_VALUE_MAX} caractères au plus) ou d'un type non pris en charge.`,
    'alternatives.types': `Une valeur du brouillon est trop longue (${DRAFT_VALUE_MAX} caractères au plus) ou d'un type non pris en charge.`,
  });

const data = Joi.object()
  .pattern(/^[a-z][a-z0-9_]{0,49}$/, value)
  .max(DRAFT_FIELDS_MAX)
  .unknown(false)
  .messages({
    'object.base': 'Le contenu du brouillon est invalide.',
    'object.max': `Un brouillon compte au plus ${DRAFT_FIELDS_MAX} champs.`,
    'object.unknown': 'Le contenu du brouillon est invalide.',
    'any.required': 'Le contenu du brouillon est requis.',
  });

const create = Joi.object({ resource: resource.required(), label: label.default('Brouillon sans titre'), data: data.required() });

const update = Joi.object({ label, data })
  .min(1)
  .messages({ 'object.min': 'Aucune modification fournie.' });

const list = Joi.object({ resource });

module.exports = { create, update, list };
