const billingItemModel = require('../models/billingItemModel');
const audit = require('../services/auditService');
const { success, failure } = require('../utils/apiResponse');

const NOT_FOUND = 'Libellé introuvable.';

async function list(req, res, next) {
  try {
    const { data, pagination, counts } = await billingItemModel.findPaginated(req.query);
    return success(res, { billing_items: data, pagination, counts });
  } catch (err) {
    return next(err);
  }
}

async function detail(req, res, next) {
  try {
    const item = await billingItemModel.findById(req.params.id);
    if (!item) return failure(res, NOT_FOUND, 404);
    return success(res, item);
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const item = await audit.record(
      req,
      {
        action: 'billing_item.create',
        resource: 'billing_items',
        details: (i) => ({ code: i.code, label: i.label, nature: i.nature, account_number: i.account_number }),
      },
      (trx) => billingItemModel.create(req.body, req.user, trx)
    );
    return success(res, item, 201);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const item = await audit.record(
      req,
      {
        action: 'billing_item.update',
        resource: 'billing_items',
        resourceId: req.params.id,
        details: (i) => ({ label: i.label, changes: req.body }),
      },
      (trx) => billingItemModel.update(req.params.id, req.body, trx)
    );
    if (!item) return failure(res, NOT_FOUND, 404);
    return success(res, item);
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const deleted = await audit.record(
      req,
      { action: 'billing_item.delete', resource: 'billing_items', resourceId: req.params.id },
      (trx) => billingItemModel.remove(req.params.id, trx)
    );
    if (!deleted) return failure(res, NOT_FOUND, 404);
    return success(res, null, 204);
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, detail, create, update, remove };
