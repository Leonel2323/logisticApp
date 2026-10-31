// Contrôle du texte rédigé par le modèle avant affichage : les chiffres viennent des routes (jetons), jamais
// du modèle. Seuls peuvent être repris les nombres déjà écrits dans la question (« 30 prochains jours ») et ceux
// des valeurs en clair envoyées au modèle (énumérations comme « 40HC » : tout le reste y est en jetons).

const { TOKEN_PATTERN } = require('./tokenMap');
const { ASSISTANT } = require('../../constants/assistant');

const DIGITS = /\d+/g;

/**
 * @param {unknown} text texte à jetons proposé par le modèle
 * @param {{ tm: import('./tokenMap').TokenMap, question: string, sent?: string }} context question mise en jetons,
 *   et résultats des fonctions tels qu'envoyés au modèle (JSON à jetons)
 * @returns {{ ok: true } | { ok: false, reason: 'vide' | 'trop_long' | 'jeton_inconnu' | 'jeton_invalide' | 'chiffre_invente' }}
 */
function checkAnswer(text, { tm, question, sent = '' }) {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, reason: 'vide' };
  if (text.length > ASSISTANT.ANSWER_MAX) return { ok: false, reason: 'trop_long' };
  const tokens = text.match(TOKEN_PATTERN) || [];
  if (tokens.some((token) => !tm.has(token))) return { ok: false, reason: 'jeton_inconnu' };
  const rest = text.replace(TOKEN_PATTERN, ' ');
  if (/\[\s*[A-Z]/.test(rest)) return { ok: false, reason: 'jeton_invalide' };
  const allowed = new Set(`${question} ${sent}`.replace(TOKEN_PATTERN, ' ').match(DIGITS) || []);
  if ((rest.match(DIGITS) || []).some((digits) => !allowed.has(digits))) return { ok: false, reason: 'chiffre_invente' };
  return { ok: true };
}

module.exports = { checkAnswer };
