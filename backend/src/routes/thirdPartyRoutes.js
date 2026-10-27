const express = require('express');
const thirdPartyController = require('../controllers/thirdPartyController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update, list } = require('../validations/thirdPartyValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);
router.use('/:id', validate(idParamSchema, 'params'));

// Lecture pour tous (choix du tiers d'un débours) ; création/modification responsables ; suppression admin.
router.get('/', requirePermission('third_parties:read'), validate(list, 'query'), thirdPartyController.list);
router.get('/:id', requirePermission('third_parties:read'), thirdPartyController.detail);
router.post('/', requirePermission('third_parties:create'), validate(create), thirdPartyController.create);
router.put('/:id', requirePermission('third_parties:update'), validate(update), thirdPartyController.update);
router.delete('/:id', requirePermission('third_parties:delete'), thirdPartyController.remove);

module.exports = router;
