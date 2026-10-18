const containerModel = require('../models/containerModel');
const audit = require('../services/auditService');
const containerService = require('../services/containerService');
const { success, failure } = require('../utils/apiResponse');
const { changeTrail } = require('../utils/changes');
const { TRACKED_FIELDS } = require('../constants/trackedChanges');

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

// Le journal garde l'écart (avant → après) et l'auteur du conteneur : la notification « modifié
// par un autre compte » en est tirée (notificationService).
async function update(req, res, next) {
  try {
    let snapshots = null;
    const container = await audit.record(
      req,
      {
        action: 'container.update',
        resource: 'containers',
        resourceId: req.params.id,
        details: (c) => ({ changes: req.body, ...changeTrail(snapshots, TRACKED_FIELDS.containers, c.container_number) }),
      },
      async (trx) => {
        const before = await containerModel.findForAudit(req.params.id, trx);
        const updated = await containerService.updateContainer(req.user, Number(req.params.id), req.body, trx);
        if (updated && before) snapshots = { before, after: await containerModel.findForAudit(req.params.id, trx) };
        return updated;
      }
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
      {
        action: 'container.delete',
        resource: 'containers',
        resourceId: req.params.id,
        details: (c) => ({ container_number: c.container_number, label: c.container_number, created_by: c.created_by ?? null }),
      },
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
        details: (c) => ({
          container_number: c.container_number,
          reason: req.body.reason,
          movement_id: c.cancelled_movement_id,
          label: c.container_number,
          created_by: c.created_by ?? null,
        }),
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
