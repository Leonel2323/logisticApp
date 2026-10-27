const thirdPartyModel = require('../models/thirdPartyModel');
const audit = require('../services/auditService');
const { success, failure } = require('../utils/apiResponse');

const NOT_FOUND = 'Tiers introuvable.';

async function list(req, res, next) {
  try {
    const { data, pagination } = await thirdPartyModel.findPaginated(req.query);
    return success(res, { third_parties: data, pagination });
  } catch (err) {
    return next(err);
  }
}

async function detail(req, res, next) {
  try {
    const thirdParty = await thirdPartyModel.findById(req.params.id);
    if (!thirdParty) return failure(res, NOT_FOUND, 404);
    return success(res, thirdParty);
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const thirdParty = await audit.record(
      req,
      { action: 'third_party.create', resource: 'third_parties', details: (t) => ({ code: t.code, name: t.name }) },
      (trx) => thirdPartyModel.create(req.body, req.user, trx)
    );
    return success(res, thirdParty, 201);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const thirdParty = await audit.record(
      req,
      {
        action: 'third_party.update',
        resource: 'third_parties',
        resourceId: req.params.id,
        details: (t) => ({ name: t.name, changes: req.body }),
      },
      (trx) => thirdPartyModel.update(req.params.id, req.body, trx)
    );
    if (!thirdParty) return failure(res, NOT_FOUND, 404);
    return success(res, thirdParty);
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const deleted = await audit.record(
      req,
      { action: 'third_party.delete', resource: 'third_parties', resourceId: req.params.id },
      (trx) => thirdPartyModel.remove(req.params.id, trx)
    );
    if (!deleted) return failure(res, NOT_FOUND, 404);
    return success(res, null, 204);
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, detail, create, update, remove };
