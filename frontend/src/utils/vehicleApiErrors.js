// Associe un message d'erreur de l'API Véhicules au champ du formulaire qu'il concerne,
// pour l'afficher sous ce champ plutôt qu'en haut de page.
const FIELD_PATTERNS = [
  ['plate_number', /immatriculation/i],
  ['type', /type de véhicule/i],
  ['status', /\ble statut\b/i],
  ['brand', /\bla marque\b/i],
  ['model', /\ble modèle\b/i],
  ['year', /\bl'année\b/i],
  ['mileage', /kilométrage/i],
  // « Le chauffeur #12 n'existe pas », « Jean Mbarga conduit déjà… », « Ce chauffeur vient… ».
  ['driver_id', /chauffeur|conduit déjà/i],
];

/**
 * @param {string} message - Message d'erreur renvoyé par l'API (en français).
 * @returns {string|null} Le champ concerné, ou null si le message en vise plusieurs ou aucun
 *   (il s'affiche alors en haut du formulaire).
 */
export function vehicleErrorField(message) {
  if (!message) return null;
  const fields = FIELD_PATTERNS.filter(([, pattern]) => pattern.test(message)).map(([field]) => field);
  return fields.length === 1 ? fields[0] : null;
}
