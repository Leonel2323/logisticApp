// Numéro de permis tel qu'il est stocké : majuscules, sans espace (« cm-pl 000001 » →
// « CM-PL000001 »). Même règle pour l'API et le modèle, pour que l'unicité ne laisse pas
// passer deux écritures du même numéro. Une valeur qui n'est pas une chaîne est rendue
// telle quelle (Joi ou le modèle la refusera).
function normalizePermitNumber(value) {
  if (typeof value !== 'string') return value;
  return value.replace(/\s+/g, '').toUpperCase();
}

module.exports = { normalizePermitNumber };
