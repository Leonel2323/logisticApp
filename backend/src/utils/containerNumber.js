// Numéro de conteneur tel qu'il est stocké : majuscules, sans espace ni tiret
// (« mscu 123456-7 » → « MSCU1234567 »). Même règle que l'import Excel, pour
// que la contrainte d'unicité ne laisse pas passer deux écritures du même numéro.
// Une valeur qui n'est pas une chaîne est rendue telle quelle (Joi la refusera).
function normalizeContainerNumber(value) {
  if (typeof value !== 'string') return value;
  return value.replace(/[\s-]/g, '').toUpperCase();
}

// Numéro stocké : 4 à 50 majuscules et chiffres (cf. containers_number_format_check).
const CONTAINER_NUMBER_PATTERN = /^[A-Z0-9]{4,50}$/;

module.exports = { normalizeContainerNumber, CONTAINER_NUMBER_PATTERN };
