// Source unique des types de client (modèle, validation Joi). Doit rester
// aligné sur la contrainte clients_type_check en base.
const CLIENT_TYPES = Object.freeze(['client', 'fournisseur', 'salarie']);
const DEFAULT_CLIENT_TYPE = 'client';

module.exports = { CLIENT_TYPES, DEFAULT_CLIENT_TYPE };
