const express = require('express');
const userController = require('../controllers/userController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { create, update, list, resetPassword } = require('../validations/userValidation');
const { idParamSchema } = require('../validations/commonValidation');

// Gestion des comptes. Pas de suppression : un compte se désactive (PATCH is_active).
const router = express.Router();

router.use(authenticate);
// Avant le contrôle des identifiants : « stats » n'en est pas un.
router.get('/stats', requirePermission('users:read'), userController.stats);
router.use('/:id', validate(idParamSchema, 'params'));

router.get('/', requirePermission('users:read'), validate(list, 'query'), userController.list);
router.get('/:id', requirePermission('users:read'), userController.detail);
router.post('/', requirePermission('users:create'), validate(create), userController.create);
router.patch('/:id', requirePermission('users:update'), validate(update), userController.update);
router.post(
  '/:id/reset-password',
  requirePermission('users:update'),
  validate(resetPassword),
  userController.resetPassword
);

module.exports = router;
