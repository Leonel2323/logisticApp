const driverModel = require('../models/driverModel');
const audit = require('../services/auditService');
const { success, failure } = require('../utils/apiResponse');
const { changeTrail } = require('../utils/changes');
const { TRACKED_FIELDS } = require('../constants/trackedChanges');

const NOT_FOUND = 'Chauffeur introuvable.';

// req.params est relu par chaque route (texte) : l'id validé est converti ici.
const driverId = (req) => Number(req.params.id);

// Sans paramètre de liste, GET /drivers garde sa forme historique : tous les chauffeurs, en
// tableau (sélecteur d'affectation). Dès qu'un filtre ou une page est demandé, la liste est
// paginée : { drivers, pagination }.
const LIST_PARAMS = ['status', 'status_reason', 'permit_category', 'permit_status', 'has_vehicle', 'search', 'page', 'limit'];

async function list(req, res, next) {
  try {
    if (!LIST_PARAMS.some((param) => param in req.query)) return success(res, await driverModel.findAll());
    const { data, pagination } = await driverModel.findPage(req.query);
    return success(res, { drivers: data, pagination });
  } catch (err) {
    return next(err);
  }
}

async function stats(req, res, next) {
  try {
    return success(res, await driverModel.getStats());
  } catch (err) {
    return next(err);
  }
}

async function expiringPermits(req, res, next) {
  try {
    const drivers = await driverModel.getExpiringPermits(req.query.days);
    return success(res, { drivers, count: drivers.length, days: req.query.days });
  } catch (err) {
    return next(err);
  }
}

async function expiredPermits(req, res, next) {
  try {
    const drivers = await driverModel.getExpiredPermits();
    return success(res, { drivers, count: drivers.length });
  } catch (err) {
    return next(err);
  }
}

async function getOne(req, res, next) {
  try {
    const driver = await driverModel.findById(driverId(req));
    if (!driver) return failure(res, NOT_FOUND, 404);
    return success(res, driver);
  } catch (err) {
    return next(err);
  }
}

async function missions(req, res, next) {
  try {
    const page = await driverModel.getMissions(driverId(req), req.query);
    if (!page) return failure(res, NOT_FOUND, 404);
    return success(res, { missions: page.data, pagination: page.pagination });
  } catch (err) {
    return next(err);
  }
}

// Chaque écriture et son entrée d'audit sont enregistrées dans UNE transaction.
async function create(req, res, next) {
  try {
    const driver = await audit.record(
      req,
      {
        action: 'driver.create',
        resource: 'drivers',
        details: (d) => ({ full_name: d.full_name, permit_number: d.permit_number, permit_category: d.permit_category, status: d.status }),
      },
      (trx) => driverModel.create(req.body, trx)
    );
    return success(res, driver, 201);
  } catch (err) {
    return next(err);
  }
}

// Le journal garde l'écart (avant → après) et l'auteur du chauffeur : la notification « modifié
// par un autre compte » en est tirée (notificationService).
async function update(req, res, next) {
  try {
    const id = driverId(req);
    let snapshots = null;
    const driver = await audit.record(
      req,
      {
        action: 'driver.update',
        resource: 'drivers',
        resourceId: id,
        details: (d) => ({ full_name: d.full_name, changes: req.body, ...changeTrail(snapshots, TRACKED_FIELDS.drivers, d.full_name) }),
      },
      async (trx) => {
        const before = await driverModel.findForAudit(id, trx);
        const updated = await driverModel.update(id, req.body, trx);
        if (updated && before) snapshots = { before, after: await driverModel.findForAudit(id, trx) };
        return updated;
      }
    );
    if (!driver) return failure(res, NOT_FOUND, 404);
    return success(res, driver);
  } catch (err) {
    return next(err);
  }
}

async function remove(req, res, next) {
  try {
    const id = driverId(req);
    let creator = null;
    const driver = await audit.record(
      req,
      {
        action: 'driver.delete',
        resource: 'drivers',
        resourceId: id,
        details: (d) => {
          const fullName = [d.first_name, d.last_name].filter(Boolean).join(' ');
          return { full_name: fullName, permit_number: d.permit_number, label: fullName, created_by: creator };
        },
      },
      async (trx) => {
        // Auteur relevé avant la suppression : la notification lui est destinée.
        creator = (await driverModel.findForAudit(id, trx))?.created_by ?? null;
        return driverModel.remove(id, trx);
      }
    );
    if (!driver) return failure(res, NOT_FOUND, 404);
    return success(res, null, 204);
  } catch (err) {
    return next(err);
  }
}

// Audit trail des affectations : qui (user_id), quand (created_at), quel chauffeur, quel véhicule.
async function assignVehicle(req, res, next) {
  try {
    const id = driverId(req);
    const driver = await audit.record(
      req,
      {
        action: 'driver.assign_vehicle',
        resource: 'drivers',
        resourceId: id,
        details: (d) => ({
          full_name: d.full_name,
          vehicle_id: d.vehicle?.id ?? null,
          plate_number: d.vehicle?.plate_number ?? null,
          reason: req.body.reason ?? null,
        }),
      },
      (trx) => driverModel.assignVehicle(id, req.body.vehicle_id, trx)
    );
    if (!driver) return failure(res, NOT_FOUND, 404);
    return success(res, driver);
  } catch (err) {
    return next(err);
  }
}

async function unassignVehicle(req, res, next) {
  try {
    const id = driverId(req);
    const driver = await audit.record(
      req,
      {
        action: 'driver.unassign_vehicle',
        resource: 'drivers',
        resourceId: id,
        details: (d) => ({
          full_name: d.full_name,
          vehicle_id: d.previous_vehicle?.id ?? null,
          plate_number: d.previous_vehicle?.plate_number ?? null,
          reason: req.body?.reason ?? null,
        }),
      },
      (trx) => driverModel.unassignVehicle(id, trx)
    );
    if (!driver) return failure(res, NOT_FOUND, 404);
    return success(res, driver);
  } catch (err) {
    return next(err);
  }
}

// Mise hors service : le journal garde le motif, la précision, le retour prévu, le statut d'avant et le
// véhicule dont le chauffeur a été retiré dans la même opération.
async function deactivate(req, res, next) {
  try {
    const id = driverId(req);
    const driver = await audit.record(
      req,
      {
        action: 'driver.deactivate',
        resource: 'drivers',
        resourceId: id,
        details: (d) => ({
          full_name: d.full_name,
          reason: d.status_reason,
          note: d.status_note ?? null,
          until: d.status_until ?? null,
          previous_status: d.previous?.status ?? null,
          previous_reason: d.previous?.status_reason ?? null,
          released_vehicle_id: d.previous_vehicle?.id ?? null,
          released_plate_number: d.previous_vehicle?.plate_number ?? null,
        }),
      },
      (trx) => driverModel.setOutOfService(id, req.body, req.user.id, trx)
    );
    if (!driver) return failure(res, NOT_FOUND, 404);
    return success(res, driver);
  } catch (err) {
    return next(err);
  }
}

async function reactivate(req, res, next) {
  try {
    const id = driverId(req);
    const driver = await audit.record(
      req,
      {
        action: 'driver.reactivate',
        resource: 'drivers',
        resourceId: id,
        details: (d) => ({ full_name: d.full_name, previous_reason: d.previous?.status_reason ?? null }),
      },
      (trx) => driverModel.putBackInService(id, req.user.id, trx)
    );
    if (!driver) return failure(res, NOT_FOUND, 404);
    return success(res, driver);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  list,
  deactivate,
  reactivate,
  stats,
  expiringPermits,
  expiredPermits,
  getOne,
  missions,
  create,
  update,
  remove,
  assignVehicle,
  unassignVehicle,
};
