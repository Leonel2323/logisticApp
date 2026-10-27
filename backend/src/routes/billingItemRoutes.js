const express = require('express');
const billingItemController = require('../controllers/billingItemController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update, list } = require('../validations/billingItemValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);
router.use('/:id', validate(idParamSchema, 'params'));

// Lecture pour tous (choix du libellé d'une ligne) ; écriture admin seul (nature et compte).
router.get('/', requirePermission('billing_items:read'), validate(list, 'query'), billingItemController.list);
router.get('/:id', requirePermission('billing_items:read'), billingItemController.detail);
router.post('/', requirePermission('billing_items:create'), validate(create), billingItemController.create);
router.put('/:id', requirePermission('billing_items:update'), validate(update), billingItemController.update);
router.delete('/:id', requirePermission('billing_items:delete'), billingItemController.remove);

module.exports = router;
