// Source unique des catégories de client (modèle, validation Joi, import Excel, seed). Doit rester
// aligné sur la contrainte clients_type_check (migration 20261022000002) : un test le vérifie.
// - intermediaire : organise le transport pour le compte de tiers ;
// - imp_exp       : importateur / exportateur (volumes importants) ;
// - hinterland    : spécificités douanières ou opérationnelles particulières ;
// - particulier   : client individuel.
const CLIENT_TYPES = Object.freeze(['intermediaire', 'imp_exp', 'hinterland', 'particulier']);
// Catégorie par défaut (import Excel, API sans catégorie) : celle des anciens « clients ».
const DEFAULT_CLIENT_TYPE = 'imp_exp';

module.exports = { CLIENT_TYPES, DEFAULT_CLIENT_TYPE };
