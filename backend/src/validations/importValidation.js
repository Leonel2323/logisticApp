const Joi = require('joi');

const excel = Joi.object({
  mode: Joi.string().valid('preview', 'commit').default('preview').messages({
    'any.only': 'Le mode doit être « preview » ou « commit ».',
  }),
});

const { IMPORT_FILE_STATUSES, IMPORT_SHARE_MAX } = require('../constants/importFiles');

// Historique des fichiers : 10 par page par défaut, comme les autres listes.
const fileList = Joi.object({
  scope: Joi.string().valid('mine', 'shared').messages({ 'any.only': 'La portée doit être « mine » ou « shared ».' }),
  status: Joi.string()
    .valid(...IMPORT_FILE_STATUSES)
    .messages({ 'any.only': `L'état doit être ${IMPORT_FILE_STATUSES.join(', ')}.` }),
  search: Joi.string().trim().allow('').max(100).messages({ 'string.max': 'La recherche ne doit pas dépasser 100 caractères.' }),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

const fileId = Joi.object({
  id: Joi.number().integer().positive().max(2147483647).required().messages({
    'number.base': 'Identifiant de fichier invalide.',
    'number.positive': 'Identifiant de fichier invalide.',
    'number.max': 'Identifiant de fichier invalide.',
  }),
});

const shareParams = fileId.keys({
  userId: Joi.number().integer().positive().max(2147483647).required().messages({
    'number.base': 'Identifiant de compte invalide.',
    'number.positive': 'Identifiant de compte invalide.',
  }),
});

const share = Joi.object({
  user_ids: Joi.array()
    .items(Joi.number().integer().positive().max(2147483647).messages({ 'number.base': 'Identifiant de compte invalide.' }))
    .min(1)
    .max(IMPORT_SHARE_MAX)
    .unique()
    .required()
    .messages({
      'any.required': 'Choisissez au moins un compte.',
      'array.min': 'Choisissez au moins un compte.',
      'array.max': `${IMPORT_SHARE_MAX} comptes au plus par partage.`,
      'array.unique': 'Un compte est choisi deux fois.',
    }),
});

const recipients = Joi.object({
  search: Joi.string().trim().allow('').max(100).messages({ 'string.max': 'La recherche ne doit pas dépasser 100 caractères.' }),
});

module.exports = { excel, fileList, fileId, shareParams, share, recipients };
