const express = require('express');
const vehicleController = require('../controllers/vehicleController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update } = require('../validations/vehicleValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);
router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('vehicles:read'), vehicleController.list);
router.get('/:id', requirePermission('vehicles:read'), vehicleController.getOne);
router.post('/', requirePermission('vehicles:create'), validate(create), vehicleController.create);
router.put('/:id', requirePermission('vehicles:update'), validate(update), vehicleController.update);
router.delete('/:id', requirePermission('vehicles:delete'), vehicleController.remove);

module.exports = router;
