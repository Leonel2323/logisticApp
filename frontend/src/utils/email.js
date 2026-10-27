// Adresse e-mail : une seule règle pour tous les formulaires (comptes, profil, clients, chauffeurs). Elle
// reprend celle du serveur (validations/emailValidation.js) : espaces retirés, minuscules, 254 caractères
// au plus, forme « partie-locale@domaine.extension ». Le serveur reste juge : une adresse acceptée ici mais
// refusée là-bas (extension inexistante, par exemple) s'affiche sous le champ.

export const EMAIL_MAX = 254;
const LOCAL_MAX = 64;

export const EMAIL_MESSAGES = Object.freeze({
  required: "L'adresse e-mail est requise.",
  invalid: "L'adresse e-mail n'est pas valide.",
  tooLong: `L'adresse e-mail ne doit pas dépasser ${EMAIL_MAX} caractères.`,
});

// Partie locale : des mots séparés par un seul point (ni au début, ni à la fin, jamais deux de suite).
// Domaine : des étiquettes de 63 caractères au plus (lettres, chiffres, tirets au milieu), puis une extension
// d'au moins deux lettres.
const EMAIL_PATTERN =
  /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;

/** Comme le serveur : sans espaces autour, en minuscules. */
export function normalizeEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function isValidEmail(value) {
  const email = String(value ?? '').trim();
  if (email.length === 0 || email.length > EMAIL_MAX) return false;
  if (email.indexOf('@') > LOCAL_MAX) return false;
  return EMAIL_PATTERN.test(email);
}

/**
 * Règle `validate` de react-hook-form : `true` ou le message à afficher sous le champ.
 * @param {string} value
 * @param {{ required?: boolean, messages?: typeof EMAIL_MESSAGES }} [options] - champ facultatif par défaut (vide
 *   accepté) ; `messages` : textes d'une autre langue (écrans traduits)
 */
export function validateEmail(value, { required = false, messages = EMAIL_MESSAGES } = {}) {
  const email = String(value ?? '').trim();
  if (email.length === 0) return required ? messages.required : true;
  if (email.length > EMAIL_MAX) return messages.tooLong;
  return isValidEmail(email) || messages.invalid;
}
