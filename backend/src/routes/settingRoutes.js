const express = require('express');
const settingController = require('../controllers/settingController');
const { authenticate, requirePermission } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { keyParam, body } = require('../validations/settingValidation');

const router = express.Router();

router.use(authenticate);

// Lecture par les responsables ; nouvelle version par l'admin seul (TVA, identité légale, démarrage).
router.get('/', requirePermission('settings:read'), settingController.overview);
router.get('/:key/history', requirePermission('settings:read'), validate(keyParam, 'params'), settingController.history);
router.post('/:key', requirePermission('settings:update'), validate(keyParam, 'params'), validate(body), settingController.addVersion);

module.exports = router;
