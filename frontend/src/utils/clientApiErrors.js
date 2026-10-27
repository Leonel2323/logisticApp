// Associe un message d'erreur de l'API Clients au champ du formulaire qu'il
// concerne, pour l'afficher sous ce champ plutôt qu'en haut de page.
// Ordre significatif : « second numéro » avant « numéro de téléphone ».
const FIELD_PATTERNS = [
  ['phone_2', /second numéro/i],
  ['phone', /numéro de téléphone/i],
  ['name', /nom (?:du|de) client/i],
  ['email', /e-?mail/i],
  ['type', /\btype\b/i],
  ['country', /\bpays\b/i],
  ['region', /\brégion\b/i],
  ['city', /\bville\b/i],
  ['street', /\badresse\b(?! e-?mail)/i],
  ['niu', /\bNIU\b/],
  ['rccm', /\bRCCM\b/],
  ['cni_number', /\bCNI\b/],
];

/**
 * @param {string} message - Message d'erreur renvoyé par l'API (en français).
 * @returns {string|null} Le champ concerné, ou null si le message en vise
 *   plusieurs ou aucun (il s'affiche alors en haut du formulaire).
 */
export function clientErrorField(message) {
  if (!message) return null;
  const fields = FIELD_PATTERNS.filter(([, pattern]) => pattern.test(message)).map(([field]) => field);
  // « Le second numéro doit être différent du premier » ne vise que phone_2.
  const unique = fields.includes('phone_2') ? ['phone_2'] : fields;
  return unique.length === 1 ? unique[0] : null;
}
