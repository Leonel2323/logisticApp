const express = require('express');
const chartOfAccountController = require('../controllers/chartOfAccountController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update } = require('../validations/chartOfAccountValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);
router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('accounts:read'), chartOfAccountController.list);
router.get('/:id', requirePermission('accounts:read'), chartOfAccountController.getOne);
router.post('/', requirePermission('accounts:create'), validate(create), chartOfAccountController.create);
router.put('/:id', requirePermission('accounts:update'), validate(update), chartOfAccountController.update);
router.delete('/:id', requirePermission('accounts:delete'), chartOfAccountController.remove);

module.exports = router;
