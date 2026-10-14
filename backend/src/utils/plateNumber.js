// Immatriculation telle qu'elle est stockée : majuscules, sans espace ni tiret
// (« trsr lt-0018 » → « TRSRLT0018 »). Même règle pour l'API, le modèle et l'import
// Excel, pour que l'unicité ne laisse pas passer deux écritures de la même plaque.
// Une valeur qui n'est pas une chaîne est rendue telle quelle (Joi ou le modèle la refusera).
function normalizePlateNumber(value) {
  if (typeof value !== 'string') return value;
  return value.replace(/[\s-]/g, '').toUpperCase();
}

// Plaque stockée : 4 à 50 majuscules et chiffres (cf. vehicles_plate_format_check).
const PLATE_NUMBER_PATTERN = /^[A-Z0-9]{4,50}$/;

module.exports = { normalizePlateNumber, PLATE_NUMBER_PATTERN };
