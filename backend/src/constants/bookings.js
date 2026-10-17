// Source unique des bornes d'un booking (validation Joi, modèle). PLANNED_QUANTITY_MAX doit
// rester aligné sur la contrainte bookings_planned_quantity_check : un test le vérifie.
const PLANNED_QUANTITY_MAX = 9999;

// Numéro saisi par l'utilisateur (tel qu'imprimé par la compagnie maritime) : lettres,
// chiffres, « - » et « / », mis en majuscules.
const BOOKING_NUMBER_PATTERN = /^[A-Z0-9][A-Z0-9/-]{1,49}$/;

module.exports = { PLANNED_QUANTITY_MAX, BOOKING_NUMBER_PATTERN };
