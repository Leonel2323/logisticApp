const express = require('express');
const auditController = require('../controllers/auditController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { list } = require('../validations/auditValidation');

// Journal d'audit : lecture seule (aucune route d'écriture, et la base refuse UPDATE/DELETE).
const router = express.Router();

router.use(authenticate);

router.get('/', requirePermission('audit:read'), validate(list, 'query'), auditController.list);

module.exports = router;
