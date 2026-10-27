// Associe un message d'erreur de l'API Chauffeurs au champ du formulaire qu'il concerne,
// pour l'afficher sous ce champ plutôt qu'en haut de page.
const FIELD_PATTERNS = [
  ['first_name', /\ble prénom\b/i],
  ['last_name', /\ble nom\b/i],
  ['phone', /téléphone/i],
  ['email', /e-mail/i],
  // « Le numéro de permis « X » est déjà attribué à Paul… », « Numéro de permis invalide ».
  ['permit_number', /numéro de permis/i],
  // « Le permis de X (catégorie D) ne permet pas de conduire un tracteur… » (véhicule conduit).
  ['permit_category', /catégorie/i],
  // « Ce permis est déjà expiré… », « Date d'expiration invalide… », « …trop lointaine ».
  ['permit_expiry', /expiration|déjà expiré/i],
  // Le statut n'est plus un champ du formulaire (fiche : « Mettre hors service ») : ses refus
  // s'affichent en haut.
];

/**
 * @param {string} message - Message d'erreur renvoyé par l'API (en français).
 * @returns {string|null} Le champ concerné, ou null si le message en vise plusieurs ou aucun
 *   (il s'affiche alors en haut du formulaire).
 */
export function driverErrorField(message) {
  if (!message) return null;
  const fields = FIELD_PATTERNS.filter(([, pattern]) => pattern.test(message)).map(([field]) => field);
  return fields.length === 1 ? fields[0] : null;
}
