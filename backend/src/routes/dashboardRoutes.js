const express = require('express');
const dashboardController = require('../controllers/dashboardController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { period, operationsPeriod, refreshOnly } = require('../validations/dashboardValidation');

const router = express.Router();

router.use(authenticate);

// Lecture seule. Indicateurs et graphiques suivent la période demandée (30 derniers jours par
// défaut) ; alertes et activité récente n'ont pas de filtre.
router.get('/stats', requirePermission('dashboard:read'), validate(period, 'query'), dashboardController.stats);
router.get('/charts', requirePermission('dashboard:read'), validate(period, 'query'), dashboardController.charts);
router.get('/alerts', requirePermission('dashboard:read'), dashboardController.alerts);
router.get('/activity', requirePermission('dashboard:read'), dashboardController.activity);

// Pilotage opérationnel (clients, bookings, conteneurs, mouvements). Même règle de droits : chaque
// bloc exige ensuite la permission de sa source. `refresh=1` recalcule malgré le cache.
router.get('/operations', requirePermission('dashboard:read'), validate(operationsPeriod, 'query'), dashboardController.operations);
router.get('/operations/alerts', requirePermission('dashboard:read'), validate(refreshOnly, 'query'), dashboardController.operationsAlerts);
router.get('/operations/activity', requirePermission('dashboard:read'), validate(refreshOnly, 'query'), dashboardController.operationsActivity);

module.exports = router;
