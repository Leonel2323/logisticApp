const express = require('express');
const containerController = require('../controllers/containerController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update, list, markProcessed, cancelProcessing } = require('../validations/containerValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);

// Avant le contrôle de /:id : sinon « stats » serait lu comme un identifiant (400).
router.get('/stats', requirePermission('containers:read'), containerController.listStats);

router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('containers:read'), validate(list, 'query'), containerController.list);
router.get('/:id', requirePermission('containers:read'), containerController.detail);
router.get('/:id/movements', requirePermission('containers:read'), containerController.movements);
router.post('/', requirePermission('containers:create'), validate(create), containerController.create);
router.put('/:id', requirePermission('containers:update'), validate(update), containerController.update);
router.delete('/:id', requirePermission('containers:delete'), containerController.remove);
router.post(
  '/:id/mark-processed',
  requirePermission('containers:process'),
  validate(markProcessed),
  containerController.markProcessed
);
router.post(
  '/:id/cancel-processing',
  requirePermission('containers:unprocess'),
  validate(cancelProcessing),
  containerController.cancelProcessing
);

module.exports = router;
