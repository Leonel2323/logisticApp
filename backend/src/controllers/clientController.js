const clientModel = require('../models/clientModel');
const audit = require('../services/auditService');
const { success, failure } = require('../utils/apiResponse');
const { changeTrail } = require('../utils/changes');
const { TRACKED_FIELDS } = require('../constants/trackedChanges');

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

// Le journal garde l'écart (avant → après) et l'auteur du client : la notification « modifié par
// un autre compte » en est tirée (notificationService).
async function update(req, res, next) {
  try {
    let snapshots = null;
    const client = await audit.record(
      req,
      {
        action: 'client.update',
        resource: 'clients',
        resourceId: req.params.id,
        details: (c) => ({ changes: req.body, ...changeTrail(snapshots, TRACKED_FIELDS.clients, c.name) }),
      },
      async (trx) => {
        const before = await clientModel.findForAudit(req.params.id, trx);
        const updated = await clientModel.update(req.params.id, req.body, trx);
        if (updated && before) snapshots = { before, after: await clientModel.findForAudit(req.params.id, trx) };
        return updated;
      }
    );
    if (!client) return failure(res, 'Client introuvable.', 404);
    return success(res, client);
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    let creator = null;
    const client = await audit.record(
      req,
      {
        action: 'client.delete',
        resource: 'clients',
        resourceId: req.params.id,
        details: (c) => ({ code: c.code, name: c.name, label: c.name, created_by: creator }),
      },
      async (trx) => {
        // Auteur relevé avant la suppression : la notification lui est destinée.
        creator = (await clientModel.findForAudit(req.params.id, trx))?.created_by ?? null;
        return clientModel.remove(req.params.id, trx);
      }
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
