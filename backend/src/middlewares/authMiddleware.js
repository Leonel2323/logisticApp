const { verifyToken } = require('../services/authService');
const { getActiveUser, getPasswordStamp } = require('../services/currentUserService');
const { PERMISSIONS, hasPermission } = require('../config/permissions');
const audit = require('../services/auditService');
const { failure } = require('../utils/apiResponse');

/**
 * Vérifie le token puis relit le compte en base : req.user porte le rôle et les
 * délégations actuels, jamais ceux figés dans le token.
 */
async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return failure(res, "En-tête Authorization manquant ou invalide.", 401);
  }

  const token = authHeader.split(' ')[1];

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    return failure(res, 'Token invalide ou expiré.', 401);
  }

  try {
    // Jeton émis avant le dernier changement de mot de passe : refusé. Un jeton sans empreinte date d'avant
    // le 2026-11-01 et expire au plus tard 7 jours après son émission.
    const [user, stamp] = await Promise.all([
      getActiveUser(payload.id),
      payload.pv === undefined ? undefined : getPasswordStamp(payload.id),
    ]);
    if (!user) return failure(res, 'Compte désactivé ou introuvable.', 401);
    if (payload.pv !== undefined && payload.pv !== stamp) {
      return failure(res, 'Session expirée : le mot de passe a été changé. Reconnectez-vous.', 401);
    }
    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Exige une permission nommée (ex. "bookings:create"), à placer avant la
 * validation du payload. Une permission inconnue fait échouer le démarrage :
 * une faute de frappe ne doit jamais laisser une route ouverte.
 * @param {string} permission
 */
function requirePermission(permission) {
  if (!Object.hasOwn(PERMISSIONS, permission)) {
    throw new Error(`Permission inconnue : ${permission}`);
  }

  function checkPermission(req, res, next) {
    // Mot de passe temporaire : seules /auth/me, /auth/logout et /auth/change-password
    // (sans permission) restent accessibles tant qu'il n'est pas changé.
    if (req.user?.must_change_password === true) {
      return failure(res, 'Vous devez changer votre mot de passe avant de continuer.', 403);
    }
    if (!hasPermission(req.user, permission)) {
      // Non attendu : la réponse ne dépend jamais du journal (logSafely ne rejette pas).
      audit.logSafely({
        userId: req.user?.id ?? null,
        action: 'access.denied',
        resource: permission.split(':')[0],
        details: { permission, method: req.method, path: req.originalUrl },
        ip: req.ip,
      });
      return failure(res, 'Accès refusé : permissions insuffisantes.', 403);
    }
    return next();
  }
  // Lu par le test qui vérifie que chaque route déclare sa permission.
  checkPermission.permission = permission;
  return checkPermission;
}

module.exports = { authenticate, requirePermission };
