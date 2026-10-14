const express = require('express');
const containerMovementController = require('../controllers/containerMovementController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { list } = require('../validations/containerMovementValidation');
const { idParamSchema } = require('../validations/commonValidation');

// Historique en lecture seule : ni création, ni modification, ni suppression
// (la base le garantit aussi, trigger trg_container_movements_append_only).
const router = express.Router();

router.use(authenticate);
router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('movements:read'), validate(list, 'query'), containerMovementController.list);
router.get('/:id', requirePermission('movements:read'), containerMovementController.getOne);

module.exports = router;
