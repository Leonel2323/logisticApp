const userModel = require('../models/userModel');
const { verifyPasswordOrDecoy, generateToken } = require('../services/authService');
const { permissionsFor } = require('../config/permissions');
const userService = require('../services/userService');
const audit = require('../services/auditService');
const { success, failure } = require('../utils/apiResponse');

async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    // Journal de sécurité : jamais le mot de passe saisi.
    const trace = (action, userId, details) => audit.logSafely({ userId, action, resource: 'auth', details, ip: req.ip });

    const user = await userModel.findByEmail(email);
    // Même travail bcrypt avec ou sans compte : le temps de réponse ne révèle pas les e-mails enregistrés.
    const valid = await verifyPasswordOrDecoy(password, user?.password_hash);
    if (!user) {
      await trace('auth.login_failed', null, { email });
      return failure(res, 'Email ou mot de passe incorrect.', 401);
    }

    if (!valid) {
      await trace('auth.login_failed', user.id, { email });
      return failure(res, 'Email ou mot de passe incorrect.', 401);
    }

    // Vérifié après le mot de passe : sans lui, on ne révèle pas qu'un compte existe.
    if (user.is_active !== true) {
      await trace('auth.login_refused', user.id, { reason: 'compte désactivé' });
      return failure(res, 'Ce compte est désactivé. Contactez un administrateur.', 403);
    }

    const token = generateToken(user);
    const { password_hash, ...safeUser } = user;
    await trace('auth.login', user.id);

    return success(res, { token, user: { ...safeUser, permissions: permissionsFor(user) } });
  } catch (err) {
    return next(err);
  }
}

// req.user a déjà été relu en base par authenticate (compte actif, rôle actuel).
async function me(req, res, next) {
  try {
    return success(res, { ...req.user, permissions: permissionsFor(req.user) });
  } catch (err) {
    return next(err);
  }
}

async function updateProfile(req, res, next) {
  try {
    const user = await userService.updateProfile(req.user, req.body);
    return success(res, { ...user, permissions: permissionsFor(user) });
  } catch (err) {
    return next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    // Les autres sessions de ce compte sont fermées ; celle-ci continue avec le nouveau jeton.
    const { token } = await userService.changePassword(req.user, req.body.current_password, req.body.new_password);
    return success(res, { message: 'Mot de passe modifié.', token });
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res, next) {
  try {
    return success(res, { message: 'Déconnexion réussie.' });
  } catch (err) {
    return next(err);
  }
}

module.exports = { login, me, updateProfile, changePassword, logout };
