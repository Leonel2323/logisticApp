const fileModel = require('../models/billingFileModel');
const billingFileService = require('../services/billingFileService');
const audit = require('../services/auditService');
const { success } = require('../utils/apiResponse');

// Dossiers DEB. Toute écriture passe par le service, dans une transaction avec son entrée d'audit ; la
// réponse renvoie ensuite la fiche relue (lignes, situation), ou la ligne écrite.

const RESOURCE = 'billing_files';

async function list(req, res, next) {
  try {
    const { data, pagination, counts, balances } = await fileModel.findPaginated(req.query);
    return success(res, { billing_files: data, pagination, counts, balances });
  } catch (err) {
    return next(err);
  }
}

async function detail(req, res, next) {
  try {
    return success(res, await billingFileService.detail(req.params.id));
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const file = await audit.record(
      req,
      {
        action: 'billing_file.create',
        resource: RESOURCE,
        details: (f) => ({ number: f.number, client_id: f.client_id, booking_id: f.booking_id, container_ids: req.body.container_ids }),
      },
      (trx) => billingFileService.create(req.user, req.body, trx)
    );
    return success(res, await billingFileService.detail(file.id), 201);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    await audit.record(
      req,
      { action: 'billing_file.update', resource: RESOURCE, resourceId: req.params.id, details: (f) => ({ number: f.number, changes: req.body }) },
      (trx) => billingFileService.update(req.user, req.params.id, req.body, trx)
    );
    return success(res, await billingFileService.detail(req.params.id));
  } catch (err) {
    return next(err);
  }
}

async function cancel(req, res, next) {
  try {
    await audit.record(
      req,
      { action: 'billing_file.cancel', resource: RESOURCE, resourceId: req.params.id, details: (f) => ({ number: f.number, reason: f.cancel_reason }) },
      (trx) => billingFileService.cancel(req.user, req.params.id, req.body.reason, trx)
    );
    return success(res, await billingFileService.detail(req.params.id));
  } catch (err) {
    return next(err);
  }
}

const lineDetails = (line, extra = {}) => ({
  line_id: line.id,
  label: line.label,
  nature: line.nature,
  actual_amount: line.actual_amount,
  third_party_id: line.third_party_id,
  receipt_ref: line.receipt_ref,
  ...extra,
});

async function addLine(req, res, next) {
  try {
    const line = await audit.record(
      req,
      { action: 'billing_file.line_create', resource: RESOURCE, resourceId: req.params.id, details: (l) => lineDetails(l) },
      (trx) => billingFileService.addLine(req.user, req.params.id, req.body, trx)
    );
    return success(res, line, 201);
  } catch (err) {
    return next(err);
  }
}

async function updateLine(req, res, next) {
  try {
    const line = await audit.record(
      req,
      {
        action: 'billing_file.line_update',
        resource: RESOURCE,
        resourceId: req.params.id,
        details: (l) => lineDetails(l, { changes: req.body }),
      },
      (trx) => billingFileService.updateLine(req.user, req.params.id, req.params.lineId, req.body, trx)
    );
    return success(res, line);
  } catch (err) {
    return next(err);
  }
}

async function removeLine(req, res, next) {
  try {
    await audit.record(
      req,
      { action: 'billing_file.line_delete', resource: RESOURCE, resourceId: req.params.id, details: (l) => lineDetails(l) },
      (trx) => billingFileService.removeLine(req.user, req.params.id, req.params.lineId, trx)
    );
    return success(res, null, 204);
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, detail, create, update, cancel, addLine, updateLine, removeLine };
