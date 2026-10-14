const express = require('express');
const driverController = require('../controllers/driverController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update } = require('../validations/driverValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);
router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('drivers:read'), driverController.list);
router.get('/:id', requirePermission('drivers:read'), driverController.getOne);
router.post('/', requirePermission('drivers:create'), validate(create), driverController.create);
router.put('/:id', requirePermission('drivers:update'), validate(update), driverController.update);
router.delete('/:id', requirePermission('drivers:delete'), driverController.remove);

module.exports = router;
