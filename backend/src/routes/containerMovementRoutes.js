const express = require('express');
const containerMovementController = require('../controllers/containerMovementController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update } = require('../validations/containerMovementValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);
router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('movements:read'), containerMovementController.list);
router.get('/:id', requirePermission('movements:read'), containerMovementController.getOne);
router.post('/', requirePermission('movements:create'), validate(create), containerMovementController.create);
router.put('/:id', requirePermission('movements:update'), validate(update), containerMovementController.update);
router.delete('/:id', requirePermission('movements:delete'), containerMovementController.remove);

module.exports = router;
