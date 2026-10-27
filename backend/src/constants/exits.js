// Sortie d'un conteneur (mouvement OUT) et bon de sortie. Doit rester aligné sur les contraintes de la
// migration 20261028000001 (exit_documents_*_check) : un test le vérifie.

// Où part le conteneur : chez un client ou un chargeur, dans un autre parc, au terminal portuaire, ou
// en un autre lieu précis (le nom du lieu est saisi dans tous les cas).
const DESTINATION_TYPES = Object.freeze(['client', 'parc', 'terminal', 'autre']);

// Pourquoi : livraison à un client, export (embarquement : navire obligatoire), transfert vers un autre parc,
// retour d'un vide, ou autre motif (à préciser).
const EXIT_REASONS = Object.freeze(['livraison', 'export', 'transfert', 'retour_vide', 'autre']);
const EXPORT_REASON = 'export';
const OTHER_REASON = 'autre';

// Longueurs : celles des colonnes (un bon doit tenir sur une page).
const LIMITS = Object.freeze({
  DESTINATION_NAME: 150,
  DESTINATION_ADDRESS: 255,
  REASON_NOTE: 255,
  VESSEL_NAME: 100,
  VOYAGE_NUMBER: 50,
  SEAL_NUMBER: 50,
  NOTES: 500,
});

// Numéro d'un bon : « BS-2026-000123 », sans trou dans l'année (compteur verrouillé dans la transaction).
const DOCUMENT_NUMBER_PATTERN = /^BS-\d{4}-\d{6}$/;
// Code de vérification imprimé dans le QR : 12 caractères non devinables (majuscules et chiffres).
const VERIFICATION_CODE_PATTERN = /^[A-Z0-9]{12}$/;

// Lien de partage avec le chauffeur : valable de 1 heure à 30 jours, 3 jours par défaut ; révocable.
const SHARE_MIN_HOURS = 1;
const SHARE_MAX_HOURS = 24 * 30;
const SHARE_DEFAULT_HOURS = 72;
// Au plus 20 liens actifs par bon : un lien par personne qui le reçoit, pas davantage.
const SHARE_MAX_ACTIVE = 20;

module.exports = {
  DESTINATION_TYPES,
  EXIT_REASONS,
  EXPORT_REASON,
  OTHER_REASON,
  LIMITS,
  DOCUMENT_NUMBER_PATTERN,
  VERIFICATION_CODE_PATTERN,
  SHARE_MIN_HOURS,
  SHARE_MAX_HOURS,
  SHARE_DEFAULT_HOURS,
  SHARE_MAX_ACTIVE,
};
