const containerModel = require('../models/containerModel');
const audit = require('../services/auditService');
const containerService = require('../services/containerService');
const containerExitService = require('../services/containerExitService');
const { success, failure } = require('../utils/apiResponse');
const { hasPermission } = require('../config/permissions');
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

// Sortie du conteneur : mouvement OUT, statut, mission du véhicule et bon de sortie, en une transaction.
// Affectation durable du chauffeur pendant une sortie : même droit que l'affectation depuis la flotte,
// et même trace au journal (sur le véhicule), écrite dans la transaction de la sortie.
const ASSIGN_FORBIDDEN = "Vous n'avez pas le droit d'affecter un chauffeur à un véhicule.";

async function exit(req, res, next) {
  try {
    if (req.body.assign_driver && !hasPermission(req.user, 'vehicles:assign')) return failure(res, ASSIGN_FORBIDDEN, 403);
    const result = await audit.record(
      req,
      {
        action: 'container.exit',
        resource: 'containers',
        resourceId: req.params.id,
        details: ({ container, document, ...result }) => ({
          container_number: container.container_number,
          label: container.container_number,
          movement_id: container.movement_id,
          document_number: document.document_number,
          destination_type: document.destination_type,
          destination_name: document.destination_name,
          reason: document.reason,
          processed: document.processed,
          vehicle_id: req.body.vehicle_id,
          driver_id: req.body.driver_id ?? null,
          driver_assigned: Boolean(result.assignment),
        }),
      },
      async (trx) => {
        const done = await containerExitService.exitContainer(req.user, req.params.id, req.body, trx);
        if (done?.assignment) {
          const { assignment } = done;
          await audit.log(
            {
              userId: req.user?.id ?? null,
              action: 'vehicle.assign_driver',
              resource: 'vehicles',
              resourceId: assignment.vehicle_id,
              details: {
                plate_number: assignment.plate_number,
                driver_id: assignment.driver_id,
                driver_name: assignment.driver_name,
                previous_driver_id: null,
                reason: `Affecté lors de la sortie du conteneur ${done.container.container_number} (bon ${done.document.document_number}).`,
              },
              ip: req.ip ?? null,
            },
            trx
          );
        }
        return done;
      }
    );
    if (!result) return failure(res, 'Conteneur introuvable.', 404);
    return success(res, { container: result.container, exit_document: result.document, driver_assignment: result.assignment ?? null }, 201);
  } catch (err) {
    return next(err);
  }
}

// Retour sur le parc d'un conteneur sorti sans être traité (il reste « en cours »).
async function returnToYard(req, res, next) {
  try {
    const container = await audit.record(
      req,
      {
        action: 'container.return',
        resource: 'containers',
        resourceId: req.params.id,
        details: (c) => ({ container_number: c.container_number, label: c.container_number, movement_id: c.movement_id }),
      },
      (trx) => containerExitService.returnContainer(req.user, req.params.id, req.body, trx)
    );
    if (!container) return failure(res, 'Conteneur introuvable.', 404);
    return success(res, container);
  } catch (err) {
    return next(err);
  }
}

// Marque « traité » un conteneur déjà sorti, sans nouveau mouvement.
async function markTreated(req, res, next) {
  try {
    const container = await audit.record(
      req,
      {
        action: 'container.process',
        resource: 'containers',
        resourceId: req.params.id,
        details: (c) => ({ container_number: c.container_number, label: c.container_number }),
      },
      (trx) => containerExitService.markTreated(req.params.id, trx)
    );
    if (!container) return failure(res, 'Conteneur introuvable.', 404);
    return success(res, container);
  } catch (err) {
    return next(err);
  }
}

// Annule la dernière sortie (et son bon) : d'un conteneur traité (annulation du traitement) ou seulement sorti.
function cancelLast({ action, onlyTreated }) {
  return async function cancel(req, res, next) {
    try {
      const container = await audit.record(
        req,
        {
          action,
          resource: 'containers',
          resourceId: req.params.id,
          details: (c) => ({
            container_number: c.container_number,
            reason: req.body.reason,
            movement_id: c.cancelled_movement_id,
            document_number: c.cancelled_document_number,
            label: c.container_number,
            created_by: c.created_by ?? null,
          }),
        },
        (trx) => containerExitService.cancelLastExit(req.user, req.params.id, { reason: req.body.reason, onlyTreated }, trx)
      );
      if (!container) return failure(res, 'Conteneur introuvable.', 404);
      return success(res, container);
    } catch (err) {
      return next(err);
    }
  };
}
const cancelProcessing = cancelLast({ action: 'container.unprocess', onlyTreated: true });
const cancelExit = cancelLast({ action: 'container.exit_cancel', onlyTreated: false });

// Bons de sortie d'un conteneur (le plus récent d'abord).
async function exitDocumentsOf(req, res, next) {
  try {
    const rows = await containerModel.listExitDocuments(req.params.id);
    if (!rows) return failure(res, 'Conteneur introuvable.', 404);
    return success(res, rows);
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

module.exports = {
  list,
  listStats,
  detail,
  create,
  update,
  remove,
  exit,
  returnToYard,
  markTreated,
  cancelProcessing,
  cancelExit,
  exitDocumentsOf,
  movements,
};
