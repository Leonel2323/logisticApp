const express = require('express');
const clientController = require('../controllers/clientController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update, list } = require('../validations/clientValidation');
const { idParamSchema } = require('../validations/commonValidation');

const router = express.Router();

router.use(authenticate);

// Avant le contrôle de /:id : sinon « stats » serait lu comme un identifiant (400).
router.get('/stats', requirePermission('clients:read'), clientController.listStats);

router.use('/:id', validate(idParamSchema, 'params'));

// Rôles par permission (config/permissions.js) : lecture pour tous,
// création/modification admin + supervisor, suppression admin.
router.get('/', requirePermission('clients:read'), validate(list, 'query'), clientController.list);
router.get('/:id', requirePermission('clients:read'), clientController.detail);
router.post('/', requirePermission('clients:create'), validate(create), clientController.create);
router.put('/:id', requirePermission('clients:update'), validate(update), clientController.update);
router.delete('/:id', requirePermission('clients:delete'), clientController.remove);

module.exports = router;
