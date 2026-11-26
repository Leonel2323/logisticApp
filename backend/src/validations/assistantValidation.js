const Joi = require('joi');
const { ASSISTANT } = require('../constants/assistant');
const { QUICK_KEYS } = require('../services/assistant/quickQuestions');

const INT_MAX = 2147483647;

const conversationId = Joi.number().integer().positive().max(INT_MAX).messages({
  'number.base': 'Conversation invalide.',
  'number.integer': 'Conversation invalide.',
  'number.positive': 'Conversation invalide.',
  'number.max': 'Conversation invalide.',
  'number.unsafe': 'Conversation invalide.',
});

// Caractères de contrôle invisibles (NUL d'un copier-coller depuis un PDF, séquences de terminal) : PostgreSQL
// refuse le NUL dans un texte. Retirés avant tout traitement ; retours à la ligne et tabulations gardés.
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

// Question posée à l'assistant ; une conversation existante à poursuivre, sinon une nouvelle.
const ask = Joi.object({
  question: Joi.string()
    .replace(CONTROL_CHARACTERS, '')
    .trim()
    .max(ASSISTANT.QUESTION_MAX)
    .required()
    .messages({
      'string.base': 'La question doit être un texte.',
      'string.empty': 'La question est obligatoire.',
      'any.required': 'La question est obligatoire.',
      'string.max': 'La question ne doit pas dépasser 500 caractères.',
    }),
  conversation_id: conversationId,
});

const quick = Joi.object({
  key: Joi.string()
    .valid(...QUICK_KEYS)
    .required()
    .messages({ 'any.only': 'Question rapide inconnue.', 'any.required': 'La question rapide est obligatoire.', 'string.base': 'Question rapide inconnue.' }),
});

const conversationParams = Joi.object({ id: conversationId.required().messages({ 'any.required': 'Conversation invalide.' }) });

module.exports = { ask, quick, conversationParams };
