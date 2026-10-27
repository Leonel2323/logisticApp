const express = require('express');
const driverController = require('../controllers/driverController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const {
  create,
  update,
  list,
  missions,
  expiring,
  assignVehicle,
  unassignVehicle,
  deactivate,
  reactivate,
} = require('../validations/driverValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);

// Avant le contrôle de /:id : sinon « stats » serait lu comme un identifiant (400).
router.get('/stats', requirePermission('drivers:read'), driverController.stats);
router.get('/expiring-permits', requirePermission('drivers:read'), validate(expiring, 'query'), driverController.expiringPermits);
router.get('/expired-permits', requirePermission('drivers:read'), driverController.expiredPermits);

router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('drivers:read'), validate(list, 'query'), driverController.list);
router.get('/:id', requirePermission('drivers:read'), driverController.getOne);
router.get('/:id/missions', requirePermission('drivers:read'), validate(missions, 'query'), driverController.missions);
router.post('/', requirePermission('drivers:create'), validate(create), driverController.create);
router.put('/:id', requirePermission('drivers:update'), validate(update), driverController.update);
router.delete('/:id', requirePermission('drivers:delete'), driverController.remove);
router.post(
  '/:id/assign-vehicle',
  requirePermission('drivers:assign'),
  validate(assignVehicle),
  driverController.assignVehicle
);
router.post(
  '/:id/unassign-vehicle',
  requirePermission('drivers:assign'),
  validate(unassignVehicle),
  driverController.unassignVehicle
);
// Mise hors service (motif obligatoire) et remise en service, tracées au journal d'audit.
router.post('/:id/deactivate', requirePermission('drivers:update'), validate(deactivate), driverController.deactivate);
router.post('/:id/reactivate', requirePermission('drivers:update'), validate(reactivate), driverController.reactivate);

module.exports = router;
