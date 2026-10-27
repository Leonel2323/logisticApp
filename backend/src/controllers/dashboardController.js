const dashboardService = require('../services/dashboardService');
const operationsService = require('../services/dashboardOperationsService');
const { success } = require('../utils/apiResponse');

// Tableau de bord, en lecture seule. La route exige `dashboard:read` (tous les rôles) ; chaque bloc
// est ensuite filtré par la permission de sa source (dashboardService) : on passe donc le compte
// connecté, jamais un rôle lu dans la requête. Les filtres arrivent déjà validés (period).

async function stats(req, res, next) {
  try {
    return success(res, await dashboardService.getGlobalStats(req.query, req.user));
  } catch (err) {
    return next(err);
  }
}

async function charts(req, res, next) {
  try {
    return success(res, await dashboardService.getChartsData(req.query, req.user));
  } catch (err) {
    return next(err);
  }
}

async function alerts(req, res, next) {
  try {
    return success(res, await dashboardService.getAlerts(req.user));
  } catch (err) {
    return next(err);
  }
}

async function activity(req, res, next) {
  try {
    return success(res, await dashboardService.getRecentActivity(req.user));
  } catch (err) {
    return next(err);
  }
}

// Pilotage opérationnel. `refresh` (validé) demande un recalcul malgré le cache ; le reste de la
// requête (période) est passé au service, qui la contrôle aussi.

async function operations(req, res, next) {
  try {
    const { refresh, ...filters } = req.query;
    return success(res, await operationsService.getOverview(filters, req.user, { fresh: refresh === true }));
  } catch (err) {
    return next(err);
  }
}

async function operationsAlerts(req, res, next) {
  try {
    return success(res, await operationsService.getAlerts(req.user, { fresh: req.query.refresh === true }));
  } catch (err) {
    return next(err);
  }
}

async function operationsActivity(req, res, next) {
  try {
    return success(res, await operationsService.getActivity(req.user, { fresh: req.query.refresh === true }));
  } catch (err) {
    return next(err);
  }
}

module.exports = { stats, charts, alerts, activity, operations, operationsAlerts, operationsActivity };
