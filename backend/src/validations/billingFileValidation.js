const Joi = require('joi');
const { FILE_STATUSES, RECEIPT_TYPES, PAID_FROM, LINE_QUANTITY_MAX, AMOUNT_MAX } = require('../constants/billing');
const { INT_MAX, pageNumber, pageSize } = require('./commonValidation');
const { daySchema } = require('./dates');

// Dossiers DEB et leurs lignes. Le numéro, le statut, la date d'ouverture, la nature, le libellé et le compte
// ne viennent jamais du client : le serveur les attribue (champs inconnus retirés par le middleware validate).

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
      'any.required': `${label} est requis.`,
    });

const amount = (label) =>
  Joi.number()
    .integer()
    .min(0)
    .max(AMOUNT_MAX)
    .messages({
      'number.base': `${label} doit être un montant entier positif en FCFA.`,
      'number.integer': `${label} doit être un montant entier positif en FCFA.`,
      'number.min': `${label} doit être un montant entier positif en FCFA.`,
      'number.unsafe': `${label} doit être un montant entier positif en FCFA.`,
      'number.max': `${label} ne doit pas dépasser 1 000 milliards de FCFA.`,
    });

const text = (label, max, { upper = false } = {}) => {
  let schema = Joi.string().trim().max(max);
  if (upper) schema = schema.uppercase();
  return schema.allow('', null).messages({
    'string.base': `${label} doit être un texte.`,
    'string.max': `${label} ne doit pas dépasser ${max} caractères.`,
  });
};

/** Un texte facultatif vidé ('') est enregistré comme absent (null). */
const blankToNull = (keys) => (value) => {
  const result = { ...value };
  keys.forEach((key) => {
    if (result[key] === '') result[key] = null;
  });
  return result;
};

const FILE_TEXTS = {
  legacy_ref: text('L’ancien numéro du dossier', 30, { upper: true }),
  customs_regime: text('Le régime douanier', 60),
  bl_number: text('Le numéro de BL', 60, { upper: true }),
  vessel: text('Le navire', 100),
  shipping_agent: text('Le consignataire', 100),
  goods_description: text('La marchandise', 300),
  clearance_place: text('Le lieu de dédouanement', 100),
  repertoire_number: text('Le numéro de répertoire', 40),
  ct_number: text('Le numéro de CT', 40),
};

const fileFields = {
  client_id: id('Le client du dossier').messages({ 'any.required': 'Le client du dossier est requis.' }),
  booking_id: id('Le booking').allow(null),
  container_ids: Joi.array()
    .items(id('Le conteneur'))
    .unique()
    .max(200)
    .messages({
      'array.base': 'Les conteneurs doivent être une liste.',
      'array.unique': 'Un conteneur ne peut figurer qu’une fois dans le dossier.',
      'array.max': 'Un dossier compte au plus 200 conteneurs.',
    }),
  taxable_value: amount('La valeur imposable').allow(null),
  ...FILE_TEXTS,
};
const fileTextKeys = Object.keys(FILE_TEXTS);

const create = Joi.object({
  ...fileFields,
  client_id: fileFields.client_id.required(),
  container_ids: fileFields.container_ids.default([]),
}).custom(blankToNull(fileTextKeys));

const update = Joi.object(fileFields)
  .min(1)
  .messages({ 'object.min': 'Aucune modification fournie.' })
  .custom(blankToNull(fileTextKeys));

const cancel = Joi.object({
  reason: Joi.string().trim().min(5).max(500).required().messages({
    'string.base': 'Le motif d’annulation doit être un texte.',
    'string.empty': 'Le motif d’annulation est requis.',
    'string.min': 'Le motif d’annulation doit contenir au moins 5 caractères.',
    'string.max': 'Le motif d’annulation ne doit pas dépasser 500 caractères.',
    'any.required': 'Le motif d’annulation est requis.',
  }),
});

const list = Joi.object({
  search: Joi.string().trim().min(1).max(100).messages({ 'string.max': 'La recherche ne doit pas dépasser 100 caractères.' }),
  status: Joi.string()
    .valid(...FILE_STATUSES)
    .messages({ 'any.only': `Le statut doit être : ${FILE_STATUSES.join(', ')}.` }),
  client_id: id('Le client'),
  booking_id: id('Le booking'),
  page: pageNumber.default(1),
  limit: pageSize.default(10),
});

const LINE_TEXTS = ['receipt_ref'];

const lineFields = {
  quantity: Joi.number().integer().min(1).max(LINE_QUANTITY_MAX).messages({
    'number.base': `La quantité doit être un nombre entier entre 1 et ${LINE_QUANTITY_MAX}.`,
    'number.integer': `La quantité doit être un nombre entier entre 1 et ${LINE_QUANTITY_MAX}.`,
    'number.min': `La quantité doit être un nombre entier entre 1 et ${LINE_QUANTITY_MAX}.`,
    'number.max': `La quantité doit être un nombre entier entre 1 et ${LINE_QUANTITY_MAX}.`,
  }),
  unit_price: amount('Le prix unitaire').allow(null),
  estimated_amount: amount('Le montant prévu').allow(null),
  actual_amount: amount('Le montant réel').allow(null),
  third_party_id: id('Le tiers').allow(null),
  receipt_type: Joi.string()
    .valid(...RECEIPT_TYPES)
    .allow(null)
    .messages({ 'any.only': 'Type de pièce inconnu.', 'string.base': 'Type de pièce inconnu.' }),
  receipt_ref: text('La référence de la pièce', 60),
  receipt_date: daySchema('La date de la pièce', { notInFuture: true }).allow(null),
  paid_from: Joi.string()
    .valid(...PAID_FROM)
    .allow(null)
    .messages({ 'any.only': `Le mode de paiement doit être : ${PAID_FROM.join(', ')}.` }),
  recovered_at: daySchema('La date de récupération', { notInFuture: true }).allow(null),
};

const lineCreate = Joi.object({
  item_id: id('Le libellé du catalogue').required().messages({ 'any.required': 'Le libellé du catalogue est requis.' }),
  ...lineFields,
}).custom(blankToNull(LINE_TEXTS));

const lineUpdate = Joi.object({
  item_id: Joi.any()
    .forbidden()
    .messages({ 'any.unknown': 'Le libellé d’une ligne ne change pas : supprimez-la et saisissez-en une autre.' }),
  ...lineFields,
})
  .min(1)
  .messages({ 'object.min': 'Aucune modification fournie.' })
  .custom(blankToNull(LINE_TEXTS));

const lineParams = Joi.object({
  id: id("L'identifiant du dossier").required().messages({ 'any.required': "L'identifiant du dossier est requis." }),
  lineId: id("L'identifiant de la ligne").required().messages({ 'any.required': "L'identifiant de la ligne est requis." }),
});

module.exports = { create, update, cancel, list, lineCreate, lineUpdate, lineParams };
