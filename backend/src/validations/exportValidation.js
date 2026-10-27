const Joi = require('joi');
const { idParamSchema, pageNumber, pageSize } = require('./commonValidation');
const { EXPORT_MODULES, EXPORT_FORMATS, EXPORT_NAME_MAX, EXPORT_SORTS } = require('../constants/exports');

// « Mes téléchargements ». Les filtres d'un export sont ceux de l'écran du module : leur schéma
// dépend du module, ils sont donc validés par le service (schéma de la liste du module).
const module_ = Joi.string()
  .valid(...EXPORT_MODULES)
  .messages({ 'any.only': 'Module inconnu : export impossible.', 'any.required': 'Le module à exporter est obligatoire.' });

const create = Joi.object({
  module: module_.required(),
  format: Joi.string()
    .valid(...EXPORT_FORMATS)
    .required()
    .messages({ 'any.only': 'Le format doit être PDF ou Excel.', 'any.required': 'Le format est obligatoire.' }),
  filters: Joi.object().unknown(true).default({}).messages({ 'object.base': 'Les filtres doivent être un objet.' }),
});

// Format, recherche dans le nom, « expire bientôt » et tri : une valeur inconnue est refusée (jamais
// transmise à la base) ; une recherche vide ne filtre rien.
const list = Joi.object({
  module: module_,
  format: Joi.string()
    .valid(...EXPORT_FORMATS)
    .messages({ 'any.only': 'Le format doit être PDF ou Excel.', 'string.empty': 'Le format doit être PDF ou Excel.' }),
  search: Joi.string().trim().max(100).allow('').messages({ 'string.max': 'La recherche ne doit pas dépasser 100 caractères.' }),
  expiring: Joi.boolean().messages({ 'boolean.base': 'Le filtre « expire bientôt » doit être vrai ou faux.' }),
  sort: Joi.string()
    .valid(...EXPORT_SORTS)
    .messages({ 'any.only': 'Tri inconnu.', 'string.empty': 'Tri inconnu.' }),
  page: pageNumber.default(1),
  limit: pageSize.default(10),
}).custom((value) => {
  // Recherche vide : aucun filtre (une URL « ?search= » ne change rien).
  if (value.search === '') {
    const { search: _search, ...rest } = value;
    return rest;
  }
  return value;
});

const rename = Joi.object({
  name: Joi.string()
    .trim()
    .min(1)
    .max(EXPORT_NAME_MAX)
    .required()
    .messages({
      'string.empty': 'Le nom ne peut pas être vide.',
      'any.required': 'Le nom est obligatoire.',
      'string.max': `Le nom ne doit pas dépasser ${EXPORT_NAME_MAX} caractères.`,
    }),
});

module.exports = { create, list, rename, exportId: idParamSchema };
