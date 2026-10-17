// Associe un message d'erreur de l'API Bookings au champ du formulaire qu'il
// concerne, pour l'afficher sous ce champ plutôt qu'en haut de page.
const FIELD_PATTERNS = [
  ['booking_number', /num[ée]ro de booking/i],
  ['shipping_company', /compagnie/i],
  ['client_id', /\bclient\b/i],
  ['end_date', /date de fin/i],
  ['start_date', /date de d[ée]but/i],
  ['planned_quantity', /conteneurs pr[ée]vus/i],
];

/**
 * @param {string} message - Message d'erreur renvoyé par l'API (en français).
 * @returns {string|null} Le champ concerné, ou null si le message en vise
 *   plusieurs ou aucun (il s'affiche alors en haut du formulaire).
 */
export function bookingErrorField(message) {
  if (!message) return null;
  const fields = FIELD_PATTERNS.filter(([, pattern]) => pattern.test(message)).map(([field]) => field);
  // « La date de fin doit être postérieure ou égale à la date de début » vise la date de fin.
  if (fields.includes('end_date')) return 'end_date';
  return fields.length === 1 ? fields[0] : null;
}
