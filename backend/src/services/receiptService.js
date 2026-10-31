// Encaissements : saisie (provision, règlement, remboursement) et annulation motivée. Chaque écriture reçoit
// la transaction de l'appelant (audit.record) : encaissement et journal réussissent ou échouent ensemble.
// Le verrou du dossier passe d'abord, comme à l'émission d'une facture : deux opérations sur un même
// dossier ne se croisent jamais, et le plafond d'un remboursement se juge sur des chiffres à jour.
const fileModel = require('../models/billingFileModel');
const receiptModel = require('../models/receiptModel');
const { paymentSituation } = require('./billingMath');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

const NOT_FOUND = 'Encaissement introuvable.';
const blankToNull = (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);
const formatAmount = (amount) => `${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;

/** Ce que le statut du dossier permet : une provision avant ou après la facture, un règlement après. */
function assertKindAllowed(kind, fileStatus) {
  if (kind === 'provision' && !['ouvert', 'facture'].includes(fileStatus)) {
    throw httpError(409, 'Une provision se reçoit sur un dossier ouvert ou facturé : ce dossier est annulé.');
  }
  if (kind === 'reglement' && fileStatus !== 'facture') {
    throw httpError(409, 'Un règlement paie une facture : le dossier doit être facturé.');
  }
}

async function create(actor, fileId, data, trx) {
  const file = await fileModel.lockById(fileId, trx);
  if (!file) throw httpError(404, 'Dossier introuvable.');
  assertKindAllowed(data.kind, file.status);

  if (data.kind === 'remboursement') {
    const { to_refund: toRefund } = paymentSituation({ fileStatus: file.status, ...(await receiptModel.totalsForFile(fileId, trx)) });
    if (toRefund === 0) throw httpError(409, 'Aucun trop-perçu à rembourser sur ce dossier.');
    if (data.amount > toRefund) {
      throw httpError(409, `Remboursement trop élevé : le client n’a que ${formatAmount(toRefund)} à recevoir.`);
    }
  }

  return receiptModel.insert(
    {
      file_id: file.id,
      client_id: file.client_id,
      kind: data.kind,
      amount: data.amount,
      received_on: data.received_on,
      method: data.method,
      reference: blankToNull(data.reference),
      note: blankToNull(data.note),
      created_by: actor.id,
    },
    trx
  );
}

/**
 * Annulation motivée et définitive (l'encaissement reste visible). Une provision ou un règlement ne s'annule
 * pas s'il laisse des remboursements supérieurs à ce qui reste encaissé : on annule d'abord ces remboursements.
 */
async function reverse(actor, id, reason, trx) {
  const found = await receiptModel.findById(id, trx);
  if (!found) throw httpError(404, NOT_FOUND);
  const file = await fileModel.lockById(found.file_id, trx);
  const receipt = await receiptModel.lockById(id, trx);
  if (receipt.reversed_at) throw httpError(409, 'Encaissement déjà annulé.');

  if (receipt.kind !== 'remboursement') {
    const { provisions, settlements, refunds } = await receiptModel.totalsForFile(file.id, trx);
    if (provisions + settlements - receipt.amount - refunds < 0) {
      throw httpError(409, 'Annulez d’abord les remboursements de ce dossier : ils dépasseraient ce qui reste encaissé.');
    }
  }
  return receiptModel.markReversed(id, { reverse_reason: reason, reversed_at: new Date(), reversed_by: actor.id }, trx);
}

module.exports = { create, reverse };
