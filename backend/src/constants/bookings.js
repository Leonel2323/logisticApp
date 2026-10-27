// Source unique des bornes d'un booking (validation Joi, modèle). PLANNED_QUANTITY_MAX doit
// rester aligné sur la contrainte bookings_planned_quantity_check : un test le vérifie.
const PLANNED_QUANTITY_MAX = 9999;

// Numéro saisi par l'utilisateur (tel qu'imprimé par la compagnie maritime) : lettres,
// chiffres, « - » et « / », mis en majuscules.
const BOOKING_NUMBER_PATTERN = /^[A-Z0-9][A-Z0-9/-]{1,49}$/;

// Statut d'un booking, calculé (jamais saisi) à partir de ses conteneurs et de sa date de fin
// (bookingModel.STATUS_SQL). Du plus prioritaire au moins prioritaire :
// - cloture    : au moins un conteneur, tous traités, autant que prévu ;
// - retard     : des conteneurs restent à enlever et la date de fin est dépassée ;
// - en_cours   : le traitement a commencé : au moins un conteneur « en cours » (sorti, traitement
//                non terminé) ou déjà traité ;
// - en_attente : sinon, rien n'a commencé (booking à sa création, conteneurs sur le parc).
// L'ordre est celui des cartes de filtrage de la liste.
const BOOKING_STATUSES = Object.freeze(['en_attente', 'en_cours', 'retard', 'cloture']);

module.exports = { PLANNED_QUANTITY_MAX, BOOKING_NUMBER_PATTERN, BOOKING_STATUSES };
