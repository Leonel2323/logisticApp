const clientModel = require('../models/clientModel');
const audit = require('../services/auditService');
const { success, failure } = require('../utils/apiResponse');

async function list(req, res, next) {
  try {
    const { data, pagination } = await clientModel.findPaginated(req.query);
    return success(res, { clients: data, pagination });
  } catch (err) {
    return next(err);
  }
}

async function detail(req, res, next) {
  try {
    const client = await clientModel.findDetail(req.params.id);
    if (!client) return failure(res, 'Client introuvable.', 404);
    return success(res, client);
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const client = await audit.record(
      req,
      { action: 'client.create', resource: 'clients', details: (c) => ({ code: c.code, name: c.name }) },
      (trx) => clientModel.create(req.body, trx)
    );
    return success(res, client, 201);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const client = await audit.record(
      req,
      { action: 'client.update', resource: 'clients', resourceId: req.params.id, details: () => ({ changes: req.body }) },
      (trx) => clientModel.update(req.params.id, req.body, trx)
    );
    if (!client) return failure(res, 'Client introuvable.', 404);
    return success(res, client);
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const client = await audit.record(
      req,
      { action: 'client.delete', resource: 'clients', resourceId: req.params.id, details: (c) => ({ code: c.code, name: c.name }) },
      (trx) => clientModel.remove(req.params.id, trx)
    );
    if (!client) return failure(res, 'Client introuvable.', 404);
    return success(res, null, 204);
  } catch (err) {
    return next(err);
  }
}

// Indicateurs de la liste (cartes de filtrage de l'écran) : clients par type.
async function listStats(req, res, next) {
  try {
    return success(res, await clientModel.getListStats());
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, listStats, detail, create, update, remove };
