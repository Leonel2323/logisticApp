// Numéro de conteneur tel qu'il est stocké : majuscules, sans espace ni tiret
// (« mscu 123456-7 » → « MSCU1234567 »). Même règle que l'import Excel, pour
// que la contrainte d'unicité ne laisse pas passer deux écritures du même numéro.
// Une valeur qui n'est pas une chaîne est rendue telle quelle (Joi la refusera).
function normalizeContainerNumber(value) {
  if (typeof value !== 'string') return value;
  return value.replace(/[\s-]/g, '').toUpperCase();
}

module.exports = { normalizeContainerNumber };
