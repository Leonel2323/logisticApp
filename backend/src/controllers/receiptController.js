const receiptService = require('../services/receiptService');
const billingFileService = require('../services/billingFileService');
const audit = require('../services/auditService');
const { success } = require('../utils/apiResponse');

// Encaissements. La saisie et l'annulation passent par le service, dans une transaction avec leur entrée
// d'audit ; la réponse renvoie ensuite la situation de paiement du dossier, relue.

const RESOURCE = 'client_receipts';

async function create(req, res, next) {
  try {
    const receipt = await audit.record(
      req,
      {
        action: 'receipt.create',
        resource: RESOURCE,
        details: (r) => ({ file_id: r.file_id, kind: r.kind, amount: r.amount, method: r.method, reference: r.reference, label: `#${r.id}` }),
      },
      (trx) => receiptService.create(req.user, req.params.id, req.body, trx)
    );
    return success(res, { receipt, payment: await billingFileService.paymentOf(receipt.file_id) }, 201);
  } catch (err) {
    return next(err);
  }
}

async function reverse(req, res, next) {
  try {
    const receipt = await audit.record(
      req,
      {
        action: 'receipt.reverse',
        resource: RESOURCE,
        resourceId: req.params.id,
        details: (r) => ({ file_id: r.file_id, kind: r.kind, amount: r.amount, reason: r.reverse_reason, label: `#${r.id}` }),
      },
      (trx) => receiptService.reverse(req.user, req.params.id, req.body.reason, trx)
    );
    return success(res, { receipt, payment: await billingFileService.paymentOf(receipt.file_id) });
  } catch (err) {
    return next(err);
  }
}

module.exports = { create, reverse };
