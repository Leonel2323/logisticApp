// Numéros de téléphone au standard international E.164 (+237699001122) :
// un seul format stocké, quelle que soit la saisie ("699 00 11 22",
// "+237 699-00-11-22", "00237 699001122"…). Sans indicatif, le numéro est
// considéré camerounais.
const { parsePhoneNumberFromString } = require('libphonenumber-js');

const DEFAULT_PHONE_COUNTRY = 'CM';
// Contrainte en base (migration 20261015000003) : + puis 8 à 15 chiffres.
const E164_PATTERN = '^\\+[1-9][0-9]{7,14}$';

// Exemples repris dans les messages d'erreur.
const PHONE_EXAMPLES = '+237 699 00 11 22, 699 00 11 22 ou 00237 699 00 11 22';

// Séparateurs de plusieurs numéros dans une même cellule Excel.
const PHONE_LIST_SEPARATORS = /[/,;|]+/;

/**
 * Numéro au format E.164, ou null s'il est vide ou invalide (longueur ou
 * préfixe impossible pour le pays).
 */
function toE164(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const phone = parsePhoneNumberFromString(value.trim(), DEFAULT_PHONE_COUNTRY);
  return phone?.isValid() ? phone.number : null;
}

/**
 * Plusieurs numéros saisis dans une même cellule ("699001122 / 677001122").
 * Renvoie les numéros valides (E.164, sans doublon, dans l'ordre) et les
 * morceaux illisibles tels quels.
 */
function extractPhones(value) {
  const phones = [];
  const invalid = [];
  if (typeof value !== 'string') return { phones, invalid };

  value
    .split(PHONE_LIST_SEPARATORS)
    .map((part) => part.trim())
    .filter(Boolean)
    .forEach((part) => {
      const phone = toE164(part);
      if (!phone) invalid.push(part);
      else if (!phones.includes(phone)) phones.push(phone);
    });
  return { phones, invalid };
}

// Affichage lisible, comme à l'écran (frontend utils/phone.js) : un numéro camerounais groupé
// (+237 6 99 00 11 22), un numéro étranger tel quel.
const CAMEROON_DISPLAY = /^\+237([26])(\d{2})(\d{2})(\d{2})(\d{2})$/;

function formatPhone(value) {
  const match = CAMEROON_DISPLAY.exec(String(value ?? ''));
  return match ? `+237 ${match.slice(1).join(' ')}` : String(value ?? '');
}

module.exports = { DEFAULT_PHONE_COUNTRY, E164_PATTERN, PHONE_EXAMPLES, toE164, extractPhones, formatPhone };
