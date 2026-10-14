// Source unique des valeurs de conteneur (validation Joi, filtres, stats des bookings,
// import Excel, seed). Doit rester aligné sur les contraintes en base :
// containers_type_check, containers_state_check, containers_category_check.
// L'ordre de CONTAINER_TYPES est celui des lignes de stats d'un booking.
const CONTAINER_TYPES = Object.freeze(['40HC', '40FT', '20FT', '10FT']);
const CONTAINER_STATES = Object.freeze(['PLEIN', 'VIDE']);
const CONTAINER_CATEGORIES = Object.freeze(['standard', 'reefer', 'open_top', 'flat_rack', 'conteneur_citerne']);
const DEFAULT_CONTAINER_CATEGORY = 'standard';

module.exports = { CONTAINER_TYPES, CONTAINER_STATES, CONTAINER_CATEGORIES, DEFAULT_CONTAINER_CATEGORY };
