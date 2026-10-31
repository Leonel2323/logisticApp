const express = require('express');
const controller = require('../controllers/receiptController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const schemas = require('../validations/receiptValidation');
const { idParamSchema } = require('../validations/commonValidation');

// Encaissements : la saisie et la lecture partent du dossier (billingFileRoutes). Ici, seulement l'annulation
// motivée, réservée à l'admin. Aucune modification ni suppression : ajout seul (trigger en base).
const router = express.Router();

router.use(authenticate);

router.post('/:id/reverse', requirePermission('receipts:reverse'), validate(idParamSchema, 'params'), validate(schemas.reverse), controller.reverse);

module.exports = router;
