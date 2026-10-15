const Joi = require('joi');
const { NOTIFICATION_ID_PATTERN, NOTIFICATION_ID_MAX_LENGTH, NOTIFICATION_IDS_MAX } = require('../constants/notifications');

const INVALID_ID = 'Identifiant de notification invalide.';

// Identifiants à marquer lus (même format que la contrainte en base). Les doublons
// sont retirés ; le service ignore ensuite ceux que le compte ne voit pas.
const ids = Joi.object({
  ids: Joi.array()
    .items(
      // Longueur de la colonne, puis format ; arrêt à la première erreur : un seul message par id.
      Joi.string()
        .max(NOTIFICATION_ID_MAX_LENGTH)
        .pattern(NOTIFICATION_ID_PATTERN)
        .prefs({ abortEarly: true })
        .messages({
          'string.base': INVALID_ID,
          'string.max': INVALID_ID,
          'string.pattern.base': INVALID_ID,
          'string.empty': INVALID_ID,
        })
    )
    .min(1)
    .max(NOTIFICATION_IDS_MAX)
    .custom((list) => [...new Set(list)])
    .required()
    .messages({
      'array.base': 'La liste des notifications doit être un tableau.',
      'array.min': 'Indiquez au moins une notification.',
      'array.max': `Au plus ${NOTIFICATION_IDS_MAX} notifications à la fois.`,
      'any.required': 'La liste des notifications est requise.',
    }),
});

module.exports = { ids };
