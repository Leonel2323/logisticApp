const express = require('express');
const fuelController = require('../controllers/fuelController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update } = require('../validations/fuelValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);
router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('fuel:read'), fuelController.list);
router.get('/:id', requirePermission('fuel:read'), fuelController.getOne);
router.post('/', requirePermission('fuel:create'), validate(create), fuelController.create);
router.put('/:id', requirePermission('fuel:update'), validate(update), fuelController.update);
router.delete('/:id', requirePermission('fuel:delete'), fuelController.remove);

module.exports = router;
