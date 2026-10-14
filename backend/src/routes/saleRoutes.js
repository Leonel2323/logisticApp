const express = require('express');
const saleController = require('../controllers/saleController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update } = require('../validations/saleValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);
router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('sales:read'), saleController.list);
router.get('/:id', requirePermission('sales:read'), saleController.getOne);
router.post('/', requirePermission('sales:create'), validate(create), saleController.create);
router.put('/:id', requirePermission('sales:update'), validate(update), saleController.update);
router.delete('/:id', requirePermission('sales:delete'), saleController.remove);

module.exports = router;
