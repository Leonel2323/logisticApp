const express = require('express');
const vehicleController = require('../controllers/vehicleController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update, list, missions, assignDriver, unassignDriver } = require('../validations/vehicleValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);

// Avant le contrôle de /:id : sinon « stats » serait lu comme un identifiant (400).
router.get('/stats', requirePermission('vehicles:read'), vehicleController.stats);

router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('vehicles:read'), validate(list, 'query'), vehicleController.list);
router.get('/:id', requirePermission('vehicles:read'), vehicleController.getOne);
router.get('/:id/missions', requirePermission('vehicles:read'), validate(missions, 'query'), vehicleController.missions);
router.post('/', requirePermission('vehicles:create'), validate(create), vehicleController.create);
router.put('/:id', requirePermission('vehicles:update'), validate(update), vehicleController.update);
router.delete('/:id', requirePermission('vehicles:delete'), vehicleController.remove);
router.post(
  '/:id/assign-driver',
  requirePermission('vehicles:assign'),
  validate(assignDriver),
  vehicleController.assignDriver
);
router.post(
  '/:id/unassign-driver',
  requirePermission('vehicles:assign'),
  validate(unassignDriver),
  vehicleController.unassignDriver
);

module.exports = router;
