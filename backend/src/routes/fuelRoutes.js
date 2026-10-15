const express = require('express');
const fuelController = require('../controllers/fuelController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const {
  create,
  update,
  list,
  stats,
  anomalies,
  exportQuery,
  vehicleStatsParams,
  vehicleStats,
} = require('../validations/fuelValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);

// Avant le contrôle de /:id : sinon « stats » ou « anomalies » serait lu comme un identifiant (400).
router.get('/stats', requirePermission('fuel:read'), validate(stats, 'query'), fuelController.stats);
router.get(
  '/stats/vehicle/:vehicleId',
  requirePermission('fuel:read'),
  validate(vehicleStatsParams, 'params'),
  validate(vehicleStats, 'query'),
  fuelController.statsByVehicle
);
router.get('/anomalies', requirePermission('fuel:anomalies'), validate(anomalies, 'query'), fuelController.anomalies);
router.get('/stations', requirePermission('fuel:read'), fuelController.stations);
router.get('/export', requirePermission('fuel:read'), validate(exportQuery, 'query'), fuelController.exportCsv);

router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('fuel:read'), validate(list, 'query'), fuelController.list);
router.get('/:id', requirePermission('fuel:read'), fuelController.getOne);
router.post('/', requirePermission('fuel:create'), validate(create), fuelController.create);
router.put('/:id', requirePermission('fuel:update'), validate(update), fuelController.update);
router.delete('/:id', requirePermission('fuel:delete'), fuelController.remove);

module.exports = router;
