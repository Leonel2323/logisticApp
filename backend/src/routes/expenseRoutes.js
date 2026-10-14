const express = require('express');
const expenseController = require('../controllers/expenseController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update } = require('../validations/expenseValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);
router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('expenses:read'), expenseController.list);
router.get('/:id', requirePermission('expenses:read'), expenseController.getOne);
router.post('/', requirePermission('expenses:create'), validate(create), expenseController.create);
router.put('/:id', requirePermission('expenses:update'), validate(update), expenseController.update);
router.delete('/:id', requirePermission('expenses:delete'), expenseController.remove);

module.exports = router;
