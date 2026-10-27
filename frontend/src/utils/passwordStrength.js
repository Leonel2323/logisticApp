// Règles identiques au serveur (userValidation) : 12 caractères minimum, 72 octets maximum
// (bcrypt ignore silencieusement la suite). La robustesse ne fait qu'aider l'utilisateur :
// seule la validité bloque l'envoi.
import i18n from '../i18n';

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_BYTES = 72;

function byteLength(value) {
  return new TextEncoder().encode(value).length;
}

/**
 * Barème : trop court = Faible ; sinon selon la variété (casse, chiffre, symbole) :
 * 0-1 → Faible, 2 → Moyen, 3 → Bon ; 16 caractères et plus ajoutent un niveau.
 * @param {string} password
 * @returns {{ score: 0|1|2|3|4, label: string, valid: boolean, tooLong: boolean,
 *            checks: { id: string, label: string, ok: boolean }[] }}
 */
export function evaluatePassword(password = '') {
  const value = String(password ?? '');
  const longEnough = value.length >= MIN_PASSWORD_LENGTH;
  const tooLong = byteLength(value) > MAX_PASSWORD_BYTES;

  const checks = [
    { id: 'length', label: i18n.t('auth:password.checks.length', { count: MIN_PASSWORD_LENGTH }), ok: longEnough },
    { id: 'case', label: i18n.t('auth:password.checks.case'), ok: /\p{Ll}/u.test(value) && /\p{Lu}/u.test(value) },
    { id: 'digit', label: i18n.t('auth:password.checks.digit'), ok: /\p{N}/u.test(value) },
    { id: 'symbol', label: i18n.t('auth:password.checks.symbol'), ok: /[^\p{L}\p{N}\s]/u.test(value) },
  ];

  let score = 0;
  if (value.length > 0) {
    const variety = checks.slice(1).filter((check) => check.ok).length;
    if (!longEnough) score = 1;
    else {
      score = variety >= 3 ? 3 : variety === 2 ? 2 : 1;
      if (value.length >= 16 && variety >= 2) score += 1;
    }
    score = Math.min(score, 4);
  }

  return { score, label: i18n.t(`auth:password.levels.${score}`), valid: longEnough && !tooLong, tooLong, checks };
}
