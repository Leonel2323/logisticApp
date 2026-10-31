const invoiceModel = require('../models/invoiceModel');
const invoiceService = require('../services/invoiceService');
const { renderInvoice, pdfFileName } = require('../services/invoicePdfService');
const audit = require('../services/auditService');
const { success, failure } = require('../utils/apiResponse');

// Factures. L'émission et l'annulation passent par le service, dans une transaction avec leur entrée
// d'audit ; la réponse renvoie ensuite la fiche relue (lignes figées, dossier).

const RESOURCE = 'invoices';
const NOT_FOUND = 'Facture introuvable.';

async function list(req, res, next) {
  try {
    const { data, pagination, counts } = await invoiceModel.findPaginated(req.query);
    return success(res, { invoices: data, pagination, counts });
  } catch (err) {
    return next(err);
  }
}

async function detail(req, res, next) {
  try {
    return success(res, await invoiceService.detail(req.params.id));
  } catch (err) {
    return next(err);
  }
}

async function preview(req, res, next) {
  try {
    return success(res, await invoiceService.preview(req.params.id));
  } catch (err) {
    return next(err);
  }
}

async function issue(req, res, next) {
  try {
    const invoice = await audit.record(
      req,
      {
        action: 'invoice.issue',
        resource: RESOURCE,
        details: (i) => ({
          number: i.number,
          file_id: i.file_id,
          kind: i.kind,
          is_specimen: i.is_specimen,
          gross_total: i.gross_total,
          confirm_example_identity: req.body.confirm_example_identity === true,
          label: i.number,
        }),
      },
      (trx) => invoiceService.issue(req.user, req.params.id, req.body, trx)
    );
    return success(res, await invoiceService.detail(invoice.id), 201);
  } catch (err) {
    return next(err);
  }
}

async function cancel(req, res, next) {
  try {
    await audit.record(
      req,
      {
        action: 'invoice.cancel',
        resource: RESOURCE,
        resourceId: req.params.id,
        details: (i) => ({ number: i.number, reason: i.cancel_reason, label: i.number }),
      },
      (trx) => invoiceService.cancel(req.user, req.params.id, req.body.reason, trx)
    );
    return success(res, await invoiceService.detail(req.params.id));
  } catch (err) {
    return next(err);
  }
}

/** PDF : jamais mis en cache (une facture annulée doit se voir comme telle), nom de fichier sûr. */
async function pdf(req, res, next) {
  try {
    const invoice = await invoiceModel.findByIdWithCode(req.params.id);
    if (!invoice) return failure(res, NOT_FOUND, 404);
    const lines = await invoiceModel.findLines(invoice.id);
    const buffer = await renderInvoice({ ...invoice, lines }, { language: req.query.lang ?? req.user?.language });
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': String(buffer.length),
      'Content-Disposition': `${req.query.download === true ? 'attachment' : 'inline'}; filename="${pdfFileName(invoice)}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.status(200).end(buffer);
  } catch (err) {
    return next(err);
  }
}

// ─── Public (sans compte) : vérification d'un papier par son QR ───────────────

async function publicVerify(req, res, next) {
  try {
    const result = await invoiceService.verify(req.params.number, req.params.code);
    if (!result) return failure(res, 'Facture introuvable ou code de vérification incorrect.', 404);
    res.set('Cache-Control', 'no-store');
    return success(res, result);
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, detail, preview, issue, cancel, pdf, publicVerify };
