const containerModel = require('../models/containerModel');
const audit = require('../services/auditService');
const containerService = require('../services/containerService');
const { success, failure } = require('../utils/apiResponse');

async function list(req, res, next) {
  try {
    const { data, pagination } = await containerModel.findAll(req.query);
    return success(res, { containers: data, pagination });
  } catch (err) {
    return next(err);
  }
}

async function detail(req, res, next) {
  try {
    const container = await containerModel.findById(req.params.id);
    if (!container) return failure(res, 'Conteneur introuvable.', 404);
    return success(res, container);
  } catch (err) {
    return next(err);
  }
}

async function create(req, res, next) {
  try {
    const container = await audit.record(
      req,
      { action: 'container.create', resource: 'containers', details: (c) => ({ container_number: c.container_number, booking_id: c.booking_id }) },
      (trx) => containerService.createContainer(req.user, req.body, trx)
    );
    return success(res, container, 201);
  } catch (err) {
    return next(err);
  }
}

async function update(req, res, next) {
  try {
    const container = await audit.record(
      req,
      { action: 'container.update', resource: 'containers', resourceId: req.params.id, details: () => ({ changes: req.body }) },
      (trx) => containerService.updateContainer(req.user, Number(req.params.id), req.body, trx)
    );
    if (!container) return failure(res, 'Conteneur introuvable.', 404);
    return success(res, container);
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const container = await audit.record(
      req,
      { action: 'container.delete', resource: 'containers', resourceId: req.params.id, details: (c) => ({ container_number: c.container_number }) },
      (trx) => containerModel.remove(req.params.id, trx)
    );
    if (!container) return failure(res, 'Conteneur introuvable.', 404);
    return success(res, null, 204);
  } catch (err) {
    return next(err);
  }
}

async function markProcessed(req, res, next) {
  try {
    const container = await audit.record(
      req,
      {
        action: 'container.process',
        resource: 'containers',
        resourceId: req.params.id,
        details: (c) => ({ container_number: c.container_number, ...req.body }),
      },
      (trx) => containerModel.markAsProcessed(req.params.id, { ...req.body, user_id: req.user.id }, trx)
    );
    if (!container) return failure(res, 'Conteneur introuvable.', 404);
    return success(res, container);
  } catch (err) {
    return next(err);
  }
}

async function cancelProcessing(req, res, next) {
  try {
    const container = await audit.record(
      req,
      {
        action: 'container.unprocess',
        resource: 'containers',
        resourceId: req.params.id,
        details: (c) => ({ container_number: c.container_number, reason: req.body.reason, movement_id: c.cancelled_movement_id }),
      },
      (trx) => containerModel.cancelProcessing(req.params.id, { reason: req.body.reason, userId: req.user.id }, trx)
    );
    if (!container) return failure(res, 'Conteneur introuvable.', 404);
    return success(res, container);
  } catch (err) {
    return next(err);
  }
}

async function movements(req, res, next) {
  try {
    const rows = await containerModel.getMovements(req.params.id);
    if (!rows) return failure(res, 'Conteneur introuvable.', 404);
    return success(res, rows);
  } catch (err) {
    return next(err);
  }
}

// Indicateurs de la liste (cartes de filtrage de l'écran) : conteneurs par état, restant à traiter.
async function listStats(req, res, next) {
  try {
    return success(res, await containerModel.getListStats());
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, listStats, detail, create, update, remove, markProcessed, cancelProcessing, movements };
