const express = require('express');
const authController = require('../controllers/authController');
const { authenticate } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');
const { rateLimit } = require('../middlewares/rateLimit');
const { login, changePassword, updateProfile } = require('../validations/authValidation');

const router = express.Router();

// Essais de connexion limités : par compte visé (on ne devine pas un mot de passe par essais répétés) et par
// adresse (on n'essaie pas tous les comptes depuis un même poste). Le bureau de FORTRANS partage une adresse :
// la limite par adresse reste large. Un succès compte comme un essai.
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LIMITS = Object.freeze({
  perAccount: Object.freeze({ max: 10, windowMs: LOGIN_WINDOW_MS }),
  perAddress: Object.freeze({ max: 30, windowMs: LOGIN_WINDOW_MS }),
});
const TOO_MANY_LOGINS = 'Trop de tentatives de connexion : patientez quelques minutes, puis réessayez.';
const loginPerAddress = rateLimit({ ...LOGIN_LIMITS.perAddress, message: TOO_MANY_LOGINS });
const loginPerAccount = rateLimit({
  ...LOGIN_LIMITS.perAccount,
  message: TOO_MANY_LOGINS,
  key: (req) => `compte:${String(req.body.email).trim().toLowerCase()}`,
});

// Pas d'inscription publique : les comptes sont créés par un admin.
// La limite par compte suit la validation : l'e-mail est alors présent et valide.
router.post('/login', loginPerAddress, validate(login), loginPerAccount, authController.login);
router.get('/me', authenticate, authController.me);
// Mon profil : chaque utilisateur modifie son propre nom (sans permission particulière).
router.patch('/me', authenticate, validate(updateProfile), authController.updateProfile);
router.post('/logout', authenticate, authController.logout);
// Sans permission : doit rester accessible avec un mot de passe temporaire.
router.post('/change-password', authenticate, validate(changePassword), authController.changePassword);

module.exports = router;
module.exports.LOGIN_LIMITS = LOGIN_LIMITS;
