const express = require('express');
const billingFileController = require('../controllers/billingFileController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const schemas = require('../validations/billingFileValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);

// Dossiers DEB : lecture pour tous ; ouverture et saisie des lignes par le personnel ; annulation motivée
// par les responsables. Aucune suppression : le numéro DEB est attribué (trigger en base).
router.get('/', requirePermission('billing:read'), validate(schemas.list, 'query'), billingFileController.list);
router.post('/', requirePermission('billing:create'), validate(schemas.create), billingFileController.create);
router.get('/:id', requirePermission('billing:read'), validate(idParamSchema, 'params'), billingFileController.detail);
router.put('/:id', requirePermission('billing:update'), validate(idParamSchema, 'params'), validate(schemas.update), billingFileController.update);
router.post(
  '/:id/cancel',
  requirePermission('billing:cancel'),
  validate(idParamSchema, 'params'),
  validate(schemas.cancel),
  billingFileController.cancel
);

// Lignes : une ligne = un libellé du catalogue = une pièce.
router.post('/:id/lines', requirePermission('billing:update'), validate(idParamSchema, 'params'), validate(schemas.lineCreate), billingFileController.addLine);
router.put(
  '/:id/lines/:lineId',
  requirePermission('billing:update'),
  validate(schemas.lineParams, 'params'),
  validate(schemas.lineUpdate),
  billingFileController.updateLine
);
router.delete('/:id/lines/:lineId', requirePermission('billing:update'), validate(schemas.lineParams, 'params'), billingFileController.removeLine);

module.exports = router;
