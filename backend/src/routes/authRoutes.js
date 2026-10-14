const express = require('express');
const authController = require('../controllers/authController');
const { authenticate } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { login, changePassword, updateProfile } = require('../validations/authValidation');

const router = express.Router();

// Pas d'inscription publique : les comptes sont créés par un admin.
router.post('/login', validate(login), authController.login);
router.get('/me', authenticate, authController.me);
// Mon profil : chaque utilisateur modifie son propre nom (sans permission particulière).
router.patch('/me', authenticate, validate(updateProfile), authController.updateProfile);
router.post('/logout', authenticate, authController.logout);
// Sans permission : doit rester accessible avec un mot de passe temporaire.
router.post('/change-password', authenticate, validate(changePassword), authController.changePassword);

module.exports = router;
