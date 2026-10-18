const vehicleModel = require('../models/vehicleModel');
const audit = require('../services/auditService');
const { success, failure } = require('../utils/apiResponse');
const { changeTrail } = require('../utils/changes');
const { TRACKED_FIELDS } = require('../constants/trackedChanges');

const NOT_FOUND = 'Véhicule introuvable.';

// req.params est relu par chaque route (texte) : l'id validé est converti ici.
const vehicleId = (req) => Number(req.params.id);

async function list(req, res, next) {
  try {
    const { data, pagination } = await vehicleModel.findAll(req.query);
    return success(res, { vehicles: data, pagination });
  } catch (err) {
    return next(err);
  }
}

async function stats(req, res, next) {
  try {
    return success(res, await vehicleModel.getStats());
  } catch (err) {
    return next(err);
  }
}

async function getOne(req, res, next) {
  try {
    const vehicle = await vehicleModel.findById(vehicleId(req));
    if (!vehicle) return failure(res, NOT_FOUND, 404);
    return success(res, vehicle);
  } catch (err) {
    return next(err);
  }
}

async function missions(req, res, next) {
  try {
    const page = await vehicleModel.getMissions(vehicleId(req), req.query);
    if (!page) return failure(res, NOT_FOUND, 404);
    return success(res, { missions: page.data, pagination: page.pagination });
  } catch (err) {
    return next(err);
  }
}

// Chaque écriture et son entrée d'audit sont enregistrées dans UNE transaction.
async function create(req, res, next) {
  try {
    const vehicle = await audit.record(
      req,
      {
        action: 'vehicle.create',
        resource: 'vehicles',
        details: (v) => ({ plate_number: v.plate_number, type: v.type, status: v.status, driver_id: v.driver_id ?? null }),
      },
      (trx) => vehicleModel.create(req.body, trx)
    );
    return success(res, vehicle, 201);
  } catch (err) {
    return next(err);
  }
}

// Le journal garde l'écart (avant → après) et l'auteur du véhicule : la notification « modifié
// par un autre compte » en est tirée (notificationService).
async function update(req, res, next) {
  try {
    const id = vehicleId(req);
    let snapshots = null;
    const vehicle = await audit.record(
      req,
      {
        action: 'vehicle.update',
        resource: 'vehicles',
        resourceId: id,
        details: (v) => ({ plate_number: v.plate_number, changes: req.body, ...changeTrail(snapshots, TRACKED_FIELDS.vehicles, v.plate_number) }),
      },
      async (trx) => {
        const before = await vehicleModel.findForAudit(id, trx);
        const updated = await vehicleModel.update(id, req.body, trx);
        if (updated && before) snapshots = { before, after: await vehicleModel.findForAudit(id, trx) };
        return updated;
      }
    );
    if (!vehicle) return failure(res, NOT_FOUND, 404);
    return success(res, vehicle);
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const id = vehicleId(req);
    let creator = null;
    const vehicle = await audit.record(
      req,
      {
        action: 'vehicle.delete',
        resource: 'vehicles',
        resourceId: id,
        details: (v) => ({ plate_number: v.plate_number, previous_driver_id: v.previous_driver_id ?? null, label: v.plate_number, created_by: creator }),
      },
      async (trx) => {
        // Auteur relevé avant la suppression : la notification lui est destinée.
        creator = (await vehicleModel.findForAudit(id, trx))?.created_by ?? null;
        return vehicleModel.remove(id, trx);
      }
    );
    if (!vehicle) return failure(res, NOT_FOUND, 404);
    return success(res, null, 204);
  } catch (err) {
    return next(err);
  }
}

// Audit trail des affectations : qui (user_id), quand (created_at), quel chauffeur, lequel avant.
async function assignDriver(req, res, next) {
  try {
    const id = vehicleId(req);
    const vehicle = await audit.record(
      req,
      {
        action: 'vehicle.assign_driver',
        resource: 'vehicles',
        resourceId: id,
        details: (v) => ({
          plate_number: v.plate_number,
          driver_id: v.driver_id,
          driver_name: v.driver?.full_name ?? null,
          previous_driver_id: v.previous_driver_id ?? null,
          reason: req.body.reason ?? null,
        }),
      },
      (trx) => vehicleModel.assignDriver(id, req.body.driver_id, trx)
    );
    if (!vehicle) return failure(res, NOT_FOUND, 404);
    return success(res, vehicle);
  } catch (err) {
    return next(err);
  }
}

async function unassignDriver(req, res, next) {
  try {
    const id = vehicleId(req);
    const vehicle = await audit.record(
      req,
      {
        action: 'vehicle.unassign_driver',
        resource: 'vehicles',
        resourceId: id,
        details: (v) => ({
          plate_number: v.plate_number,
          previous_driver_id: v.previous_driver_id,
          previous_driver_name: v.previous_driver?.full_name ?? null,
          reason: req.body?.reason ?? null,
        }),
      },
      (trx) => vehicleModel.unassignDriver(id, trx)
    );
    if (!vehicle) return failure(res, NOT_FOUND, 404);
    return success(res, vehicle);
  } catch (err) {
    return next(err);
  }
}

// ---------------------------------------------------------------------------
// Statut : missions et maintenance, rattachement d'une ancienne remorque (tracés au journal)
// ---------------------------------------------------------------------------

/** Action d'état tracée : même forme pour la fin de mission, la maintenance et le rattachement. */
function stateAction(action, run, details) {
  return async (req, res, next) => {
    try {
      const id = vehicleId(req);
      const result = await audit.record(
        req,
        { action, resource: 'vehicles', resourceId: id, details: (r) => ({ ...details(r, req), reason: req.body.reason ?? null }) },
        (trx) => run(id, req, trx)
      );
      if (!result) return failure(res, NOT_FOUND, 404);
      return success(res, result);
    } catch (err) {
      return next(err);
    }
  };
}

const endMission = stateAction(
  'vehicle.end_mission',
  (id, req, trx) => vehicleModel.endMission(id, { missionId: req.body.mission_id ?? null, userId: req.user.id }, trx),
  (r) => ({ plate_number: r.vehicle.plate_number, mission_id: r.mission?.id ?? null, status: r.vehicle.status })
);

const startMaintenance = stateAction(
  'vehicle.maintenance_start',
  (id, req, trx) => vehicleModel.startMaintenance(id, trx),
  (v) => ({ plate_number: v.plate_number, status: v.status })
);

const endMaintenance = stateAction(
  'vehicle.maintenance_end',
  (id, req, trx) => vehicleModel.endMaintenance(id, trx),
  (v) => ({ plate_number: v.plate_number, status: v.status })
);

const attachToTractor = stateAction(
  'vehicle.attach_trailer',
  (id, req, trx) => vehicleModel.attachToTractor(id, req.body.tractor_id, trx),
  (r) => ({
    trailer_plate_number: r.trailer.plate_number,
    tractor_id: r.tractor.id,
    tractor_plate_number: r.tractor.plate_number,
    previous_driver_id: r.previous_driver_id,
  })
);

module.exports = {
  list,
  stats,
  getOne,
  missions,
  create,
  update,
  remove,
  assignDriver,
  unassignDriver,
  endMission,
  startMaintenance,
  endMaintenance,
  attachToTractor,
};
