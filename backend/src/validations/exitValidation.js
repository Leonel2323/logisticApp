const Joi = require('joi');
const { INT_MAX } = require('./commonValidation');
const {
  DESTINATION_TYPES,
  EXIT_REASONS,
  EXPORT_REASON,
  OTHER_REASON,
  LIMITS,
  SHARE_MIN_HOURS,
  SHARE_MAX_HOURS,
  SHARE_DEFAULT_HOURS,
} = require('../constants/exits');
const { LANGUAGES } = require('../constants/languages');

// « a, b ou c » pour les messages d'erreur.
const listing = (values) => `${values.slice(0, -1).join(', ')} ou ${values[values.length - 1]}`;

// Champ texte facultatif : espaces retirés, vide = absent (jamais une chaîne vide en base).
const optionalText = (label, max) =>
  Joi.string()
    .trim()
    .max(max)
    .empty('')
    .allow(null)
    .messages({
      'string.base': `${label} doit être une chaîne de caractères.`,
      'string.max': `${label} ne doit pas dépasser {#limit} caractères.`,
    });

const requiredText = (label, max) =>
  Joi.string()
    .trim()
    .min(1)
    .max(max)
    .required()
    .messages({
      'string.base': `${label} doit être une chaîne de caractères.`,
      'string.empty': `${label} est requis.`,
      'string.min': `${label} est requis.`,
      'string.max': `${label} ne doit pas dépasser {#limit} caractères.`,
      'any.required': `${label} est requis.`,
    });

const positiveId = (label) =>
  Joi.number()
    .integer()
    .positive()
    .max(INT_MAX)
    .messages({
      'number.base': `${label} doit être un nombre.`,
      'number.integer': `${label} doit être un nombre entier.`,
      'number.positive': `${label} doit être un nombre positif.`,
      'number.max': `${label} est trop grand.`,
    });

// Sortie : où part le conteneur, pourquoi, avec quel véhicule et quel chauffeur, et s'il est traité.
// Le chauffeur est facultatif ici : à défaut de choix c'est celui du véhicule (le modèle refuse si le
// véhicule n'en a pas). « processed » est explicite : l'application demande toujours la réponse.
// Observations obligatoires (« RAS » quand il n'y a rien à signaler) ; le plomb d'un conteneur plein
// est exigé par le service (l'état n'est connu qu'avec la ligne du conteneur).
const exit = Joi.object({
  vehicle_id: positiveId('Le véhicule').required().messages({
    'number.base': 'Le véhicule est requis pour une sortie.',
    'any.required': 'Le véhicule est requis pour une sortie.',
  }),
  driver_id: positiveId('Le chauffeur')
    .allow(null)
    .when('assign_driver', {
      is: true,
      // null = absent : « choisissez » plutôt qu'une erreur de type.
      then: Joi.required().empty(null).messages({ 'any.required': 'Choisissez le chauffeur à affecter au véhicule.' }),
    }),
  // Le chauffeur devient celui du véhicule (droit vehicles:assign, vérifié par le contrôleur).
  assign_driver: Joi.boolean().default(false).messages({ 'boolean.base': "L'affectation du chauffeur doit être oui ou non." }),
  destination_type: Joi.string()
    .valid(...DESTINATION_TYPES)
    .required()
    .messages({
      'any.only': `Le type de destination doit être ${listing(DESTINATION_TYPES)}.`,
      'string.base': 'Le type de destination est requis.',
      'any.required': 'Le type de destination est requis.',
    }),
  destination_name: requiredText('Le nom de la destination', LIMITS.DESTINATION_NAME),
  destination_address: optionalText("L'adresse de la destination", LIMITS.DESTINATION_ADDRESS),
  reason: Joi.string()
    .valid(...EXIT_REASONS)
    .required()
    .messages({
      'any.only': `Le motif doit être ${listing(EXIT_REASONS)}.`,
      'string.base': 'Le motif de sortie est requis.',
      'any.required': 'Le motif de sortie est requis.',
    }),
  reason_note: optionalText('La précision du motif', LIMITS.REASON_NOTE).when('reason', {
    is: OTHER_REASON,
    then: Joi.string().trim().min(1).max(LIMITS.REASON_NOTE).required().messages({
      'string.base': 'Précisez le motif de la sortie.',
      'string.empty': 'Précisez le motif de la sortie.',
      'string.min': 'Précisez le motif de la sortie.',
      'string.max': `La précision du motif ne doit pas dépasser {#limit} caractères.`,
      'any.required': 'Précisez le motif de la sortie.',
    }),
  }),
  // Export : le navire est obligatoire ; navire et voyage n'ont de sens que pour un export.
  vessel_name: optionalText('Le nom du navire', LIMITS.VESSEL_NAME).when('reason', {
    is: EXPORT_REASON,
    then: Joi.string().trim().min(1).max(LIMITS.VESSEL_NAME).required().messages({
      'string.base': 'Le navire est requis pour un export.',
      'string.empty': 'Le navire est requis pour un export.',
      'string.min': 'Le navire est requis pour un export.',
      'string.max': `Le nom du navire ne doit pas dépasser {#limit} caractères.`,
      'any.required': 'Le navire est requis pour un export.',
    }),
    otherwise: Joi.any().forbidden().messages({ 'any.unknown': 'Le navire ne concerne que les exports.' }),
  }),
  voyage_number: optionalText('Le numéro de voyage', LIMITS.VOYAGE_NUMBER).when('reason', {
    is: EXPORT_REASON,
    otherwise: Joi.any().forbidden().messages({ 'any.unknown': 'Le numéro de voyage ne concerne que les exports.' }),
  }),
  seal_number: optionalText('Le numéro de plomb', LIMITS.SEAL_NUMBER),
  notes: Joi.string()
    .trim()
    .min(3)
    .max(LIMITS.NOTES)
    .required()
    .messages({
      'string.base': 'Les observations doivent être une chaîne de caractères.',
      'string.empty': 'Les observations sont requises.',
      'string.min': 'Les observations doivent contenir au moins {#limit} caractères.',
      'string.max': 'Les observations ne doivent pas dépasser {#limit} caractères.',
      'any.required': 'Les observations sont requises.',
    }),
  processed: Joi.boolean().required().messages({
    'boolean.base': 'Indiquez si le conteneur est traité.',
    'any.required': 'Indiquez si le conteneur est traité.',
  }),
});

// Retour sur le parc : véhicule et chauffeur facultatifs (transporteur extérieur possible).
const returnToYard = Joi.object({
  vehicle_id: positiveId('Le véhicule').allow(null),
  driver_id: positiveId('Le chauffeur').allow(null),
});

// Annulation d'une sortie : le motif est obligatoire (mouvement annulé, bon annulé, journal d'audit).
const cancelExit = Joi.object({
  reason: Joi.string()
    .trim()
    .min(3)
    .max(500)
    .required()
    .messages({
      'string.base': "Le motif de l'annulation doit être une chaîne de caractères.",
      'string.empty': "Le motif de l'annulation est requis.",
      'string.min': "Le motif de l'annulation doit contenir au moins {#limit} caractères.",
      'string.max': "Le motif de l'annulation ne doit pas dépasser {#limit} caractères.",
      'any.required': "Le motif de l'annulation est requis.",
    }),
});

const language = Joi.string()
  .valid(...LANGUAGES)
  .messages({ 'any.only': `La langue doit être ${listing(LANGUAGES)}.`, 'string.base': 'La langue doit être fr ou en.' });

// Lecture du PDF : langue du document (par défaut celle du bon) ; download=1 force l'enregistrement.
const pdfQuery = Joi.object({
  lang: language,
  download: Joi.boolean().truthy('1').falsy('0').messages({ 'boolean.base': 'Le paramètre download doit être 0 ou 1.' }),
});

// Nouveau lien de partage : durée de validité en heures, langue du document ouvert par le destinataire.
const shareLink = Joi.object({
  expires_in_hours: Joi.number()
    .integer()
    .min(SHARE_MIN_HOURS)
    .max(SHARE_MAX_HOURS)
    .default(SHARE_DEFAULT_HOURS)
    .messages({
      'number.base': 'La durée de validité doit être un nombre d’heures.',
      'number.integer': 'La durée de validité doit être un nombre entier d’heures.',
      'number.min': `La durée de validité doit être d'au moins ${SHARE_MIN_HOURS} heure.`,
      'number.max': `La durée de validité ne doit pas dépasser ${SHARE_MAX_HOURS} heures.`,
    }),
  language,
});

const linkParams = Joi.object({
  id: positiveId('Le bon de sortie').required().messages({ 'any.required': "L'identifiant est requis." }),
  linkId: positiveId('Le lien').required().messages({ 'any.required': "L'identifiant du lien est requis." }),
});

const suggestionsQuery = Joi.object({
  q: Joi.string().trim().max(100).empty('').messages({ 'string.max': 'La recherche ne doit pas dépasser {#limit} caractères.' }),
});

// Pages publiques : le format est vérifié avant toute requête (un jeton mal formé n'atteint pas la base).
const tokenParams = Joi.object({
  token: Joi.string()
    .pattern(/^[A-Za-z0-9_-]{43}$/)
    .required()
    .messages({ 'string.pattern.base': 'Lien invalide.', 'string.empty': 'Lien invalide.', 'any.required': 'Lien invalide.' }),
});
const verifyParams = Joi.object({
  number: Joi.string()
    .pattern(/^BS-\d{4}-\d{6}$/)
    .required()
    .messages({ 'string.pattern.base': 'Numéro de bon invalide.', 'any.required': 'Numéro de bon invalide.' }),
  code: Joi.string()
    .pattern(/^[A-Z0-9]{12}$/)
    .required()
    .messages({ 'string.pattern.base': 'Code de vérification invalide.', 'any.required': 'Code de vérification invalide.' }),
});

module.exports = { exit, returnToYard, cancelExit, pdfQuery, shareLink, linkParams, suggestionsQuery, tokenParams, verifyParams };
