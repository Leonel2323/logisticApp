const cashModel = require('../models/cashTransactionModel');
const { todayInDouala } = require('../validations/dates');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function withoutFlag({ negative, ...entry }) {
  return entry;
}

/**
 * Écriture ordinaire. Une sortie qui rendrait le solde négatif est refusée : l'erreur fait
 * annuler la transaction de l'appelant (audit.record), donc l'insertion.
 */
async function recordEntry(actor, data, trx) {
  await cashModel.lockLedger(trx);
  const entry = await cashModel.append({ ...data, created_by: actor.id }, trx);
  if (entry.negative) throw httpError(409, 'Solde de caisse insuffisant pour cette sortie.');
  return withoutFlag(entry);
}

/**
 * Contre-écriture : même montant, type opposé, datée du jour (Douala), liée à l'originale.
 * Toujours acceptée même si le solde devient négatif : bloquer une correction serait pire,
 * et un solde négatif signale l'écart à expliquer.
 * @returns la contre-écriture, ou null si l'écriture d'origine n'existe pas.
 */
async function reverseEntry(actor, id, reason, trx) {
  await cashModel.lockLedger(trx);

  const original = await cashModel.findByIdForUpdate(id, trx);
  if (!original) return null;
  if (original.reversal_of) {
    throw httpError(409, 'Une contre-écriture ne peut pas elle-même être contre-passée.');
  }
  const existing = await cashModel.findReversalOf(id, trx);
  if (existing) {
    throw httpError(409, `Cette écriture a déjà été contre-passée (écriture #${existing.id}).`);
  }

  const entry = await cashModel.append(
    {
      transaction_type: original.transaction_type === 'IN' ? 'OUT' : 'IN',
      amount: original.amount,
      transaction_date: todayInDouala(),
      description: `Contre-écriture de l'écriture #${original.id}`,
      reference: original.reference ?? null,
      reversal_of: original.id,
      reversal_reason: reason,
      created_by: actor.id,
    },
    trx
  );
  return withoutFlag(entry);
}

module.exports = { recordEntry, reverseEntry };
