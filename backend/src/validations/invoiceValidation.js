const Joi = require('joi');
const { INVOICE_KINDS, INVOICE_STATUSES } = require('../constants/billing');
const { LANGUAGES } = require('../constants/languages');
const { INT_MAX, pageNumber, pageSize } = require('./commonValidation');
const { cancel } = require('./billingFileValidation');

// Factures. Le numéro, la sorte, les montants, le taux de TVA et les lignes ne viennent jamais du client :
// le serveur les calcule à partir du dossier (champs inconnus retirés par le middleware validate).

const id = (label) =>
  Joi.number()
    .integer()
    .positive()
    .max(INT_MAX)
    .messages({
      'number.base': `${label} doit être un identifiant valide.`,
      'number.integer': `${label} doit être un identifiant valide.`,
      'number.positive': `${label} doit être un identifiant valide.`,
      'number.max': `${label} doit être un identifiant valide.`,
    });

const list = Joi.object({
  search: Joi.string().trim().min(1).max(100).messages({ 'string.max': 'La recherche ne doit pas dépasser 100 caractères.' }),
  status: Joi.string()
    .valid(...INVOICE_STATUSES)
    .messages({ 'any.only': `Le statut doit être : ${INVOICE_STATUSES.join(', ')}.` }),
  kind: Joi.string()
    .valid(...INVOICE_KINDS)
    .messages({ 'any.only': `La sorte de facture doit être : ${INVOICE_KINDS.join(', ')}.` }),
  specimen: Joi.string().valid('true', 'false').messages({ 'any.only': 'Le filtre spécimen doit être true ou false.' }),
  client_id: id('Le client'),
  file_id: id('Le dossier'),
  page: pageNumber.default(1),
  limit: pageSize.default(10),
});

// Émission : la seule saisie est la confirmation d'une identité légale de FORTRANS encore d'exemple.
const issue = Joi.object({
  confirm_example_identity: Joi.boolean().default(false).messages({ 'boolean.base': 'La confirmation doit être vrai ou faux.' }),
});

const pdfQuery = Joi.object({
  lang: Joi.string()
    .valid(...LANGUAGES)
    .messages({ 'any.only': `La langue doit être ${LANGUAGES.join(' ou ')}.`, 'string.base': 'La langue doit être fr ou en.' }),
  download: Joi.boolean().truthy('1').falsy('0').messages({ 'boolean.base': 'Le paramètre download doit être 0 ou 1.' }),
});

const verifyParams = Joi.object({
  number: Joi.string()
    .pattern(/^(FAC|SPC)\d{7}$/)
    .required()
    .messages({ 'string.pattern.base': 'Numéro de facture invalide.', 'any.required': 'Numéro de facture invalide.' }),
  code: Joi.string()
    .pattern(/^[A-Z0-9]{12}$/)
    .required()
    .messages({ 'string.pattern.base': 'Code de vérification invalide.', 'any.required': 'Code de vérification invalide.' }),
});

module.exports = { list, issue, cancel, pdfQuery, verifyParams };
