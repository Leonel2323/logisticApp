// Associe un message d'erreur de l'API Véhicules au champ du formulaire qu'il concerne,
// pour l'afficher sous ce champ plutôt qu'en haut de page.
const FIELD_PATTERNS = [
  ['plate_number', /immatriculation/i],
  ['trailer_plate_number', /semi-remorque/i],
  ['type', /type de véhicule/i],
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
  // Les choix cités entre guillemets (« Tracteur + semi-remorque ») ne désignent pas de champ.
  const text = message.replace(/«[^»]*»/g, '');
  let fields = FIELD_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([field]) => field);
  // « L'immatriculation de la semi-remorque… » : la plaque de la semi-remorque, pas celle du tracteur.
  if (fields.includes('trailer_plate_number')) fields = fields.filter((field) => field !== 'plate_number');
  return fields.length === 1 ? fields[0] : null;
}
