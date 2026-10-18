// Associe un message d'erreur de l'API Conteneurs au champ du formulaire qu'il
// concerne, pour l'afficher sous ce champ plutôt qu'en haut de page.
const FIELD_PATTERNS = [
  ['container_number', /numéro de conteneur/i],
  ['type', /\ble type\b/i],
  ['state', /\bl'état\b/i],
  ['category', /\bcatégorie\b/i],
  ['booking_id', /\ble booking\b/i],
  ['client_id', /\ble client #|client expéditeur/i],
  ['consignee_client_id', /client destinataire/i],
  ['merchandise', /\b(?:marchandise|merchandise)\b/i],
  ['arrival_datetime', /date d'arrivée/i],
];

/**
 * @param {string} message - Message d'erreur renvoyé par l'API (en français).
 * @returns {string|null} Le champ concerné, ou null si le message en vise
 *   plusieurs ou aucun (il s'affiche alors en haut du formulaire).
 */
export function containerErrorField(message) {
  if (!message) return null;
  const fields = FIELD_PATTERNS.filter(([, pattern]) => pattern.test(message)).map(([field]) => field);
  return fields.length === 1 ? fields[0] : null;
}
