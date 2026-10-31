const express = require('express');
const controller = require('../controllers/invoiceController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const schemas = require('../validations/invoiceValidation');
const { idParamSchema } = require('../validations/commonValidation');

// Factures : lecture pour tous ; annulation motivée par l'admin. Aucune modification ni suppression : une
// facture est en ajout seul (trigger en base). L'émission part du dossier (billingFileRoutes).
const router = express.Router();

router.use(authenticate);

router.get('/', requirePermission('invoices:read'), validate(schemas.list, 'query'), controller.list);
router.get('/:id', requirePermission('invoices:read'), validate(idParamSchema, 'params'), controller.detail);
router.get('/:id/pdf', requirePermission('invoices:read'), validate(idParamSchema, 'params'), validate(schemas.pdfQuery, 'query'), controller.pdf);
router.post('/:id/cancel', requirePermission('invoices:cancel'), validate(idParamSchema, 'params'), validate(schemas.cancel), controller.cancel);

module.exports = router;
