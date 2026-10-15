// Associe un message d'erreur de l'API Carburant au champ du formulaire qu'il concerne,
// pour l'afficher sous ce champ plutôt qu'en haut de page.
// Fin de mot sensible aux accents : en JavaScript, \b ne voit pas « é » comme une lettre.
const FIELD_PATTERNS = [
  ['vehicle_id', /\ble véhicule(?!\p{L})/iu],
  ['quantity_liters', /\bla quantité(?!\p{L})/iu],
  ['amount', /\ble montant(?!\p{L})/iu],
  // « Kilométrage incohérent … Vérifiez la date ou le kilométrage. » : c'est le compteur.
  ['mileage', /kilométrage/iu],
  ['station', /\bla station(?!\p{L})/iu],
  ['transaction_date', /\bla date de transaction(?!\p{L})/iu],
];

/**
 * @param {string} message - Message d'erreur renvoyé par l'API (en français).
 * @returns {string|null} Le champ concerné, ou null si le message en vise plusieurs ou aucun
 *   (il s'affiche alors en haut du formulaire).
 */
export function fuelErrorField(message) {
  if (!message) return null;
  const fields = FIELD_PATTERNS.filter(([, pattern]) => pattern.test(message)).map(([field]) => field);
  return fields.length === 1 ? fields[0] : null;
}
