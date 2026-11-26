// Règles du catalogue, vérifiées avant l'écriture (messages clairs) ; la base les impose aussi
// (billing_items_account_check, billing_items_receipts_check, trigger billing_items_lock).
const { ACCOUNT_PREFIX_BY_NATURE } = require('../constants/billing');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

const ACCOUNT_MESSAGES = {
  prestation: 'Une prestation se rattache à un compte 70 (chiffre d’affaires).',
  debours: 'Un débours se rattache à un compte 47 (débours pour le compte des clients).',
  caution: 'Une caution se rattache au compte 275 (dépôts et cautionnements versés).',
};

const LOCKED_FIELDS = ['code', 'nature', 'account_number', 'allowed_receipt_types'];

/**
 * Le compte suit la nature ; débours et caution exigent au moins un type de pièce, une prestation aucun.
 * @param {{ nature: string, allowed_receipt_types: string[] }} item - valeurs finales (après modification)
 * @param {{ account_number: string } | undefined} account - ligne du plan comptable, absente si inconnue
 */
function assertCoherent(item, account) {
  if (!account) throw httpError(400, "Ce compte n'existe pas dans le plan comptable.");
  if (!account.account_number.startsWith(ACCOUNT_PREFIX_BY_NATURE[item.nature])) {
    throw httpError(400, ACCOUNT_MESSAGES[item.nature]);
  }
  const receipts = item.allowed_receipt_types ?? [];
  if (item.nature === 'prestation' && receipts.length > 0) {
    throw httpError(400, 'Une prestation n’a pas de pièce de tiers : c’est FORTRANS qui la facture.');
  }
  if (item.nature !== 'prestation' && receipts.length === 0) {
    throw httpError(400, 'Un débours ou une caution doit accepter au moins un type de pièce justificative.');
  }
}

const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Un libellé déjà utilisé garde son code, sa nature, son compte et ses pièces (409 sinon). */
function assertUnlockedChange(current, changes) {
  if (!current.locked_at) return;
  const changed = LOCKED_FIELDS.some((field) => field in changes && !sameValue(changes[field], current[field]));
  if (changed) {
    throw httpError(409, 'Libellé déjà utilisé : son code, sa nature, son compte et ses pièces ne changent plus.');
  }
}

module.exports = { assertCoherent, assertUnlockedChange };
