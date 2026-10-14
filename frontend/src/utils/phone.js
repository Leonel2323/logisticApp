// Les numéros arrivent de l'API au format international E.164 (+237699001122).

const CAMEROON = /^\+237([26])(\d{2})(\d{2})(\d{2})(\d{2})$/;

/**
 * Affichage lisible : un numéro camerounais est groupé comme sur un annuaire
 * local (+237 6 99 00 11 22) ; un numéro étranger reste tel quel.
 * @param {string|null|undefined} value
 * @returns {string}
 */
export function formatPhone(value) {
  if (!value) return '—';
  const match = CAMEROON.exec(value);
  return match ? `+237 ${match.slice(1).join(' ')}` : value;
}

/** Lien d'appel (mobile) : tel:+237699001122, ou null sans numéro. */
export function phoneHref(value) {
  return value ? `tel:${value}` : null;
}

/** Chiffres seuls d'une saisie ("+237 699-00" → "23769900"). */
export function phoneDigits(value) {
  return (value ?? '').replace(/\D/g, '');
}

/**
 * Aperçu du numéro tel que le serveur l'enregistrera (E.164), pour les
 * saisies camerounaises sans ambiguïté : "699 00 11 22", "+237 699…",
 * "00237 699…", "237699…". null sinon (numéro étranger, saisie incomplète) :
 * le serveur reste seul juge de la validité.
 * @param {string} value
 * @returns {string|null}
 */
export function cameroonE164(value) {
  const digits = phoneDigits(value);
  const national = /^(?:00237|237)?([26]\d{8})$/.exec(digits)?.[1];
  return national ? `+237${national}` : null;
}

/**
 * Contrôle léger côté client (le serveur valide le numéro au standard E.164) :
 * caractères d'un numéro et 8 à 15 chiffres.
 * @param {string} value
 * @returns {boolean}
 */
export function isPlausiblePhone(value) {
  const text = (value ?? '').trim();
  // Un seul « + », éventuellement entre parenthèses : "(+237) 699 00 11 22".
  if (!/^[\d\s().+-]+$/.test(text) || (text.match(/\+/g)?.length ?? 0) > 1) return false;
  const digits = phoneDigits(text).replace(/^00/, '');
  return digits.length >= 8 && digits.length <= 15;
}
