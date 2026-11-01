const userModel = require('../models/userModel');
const { passwordStamp } = require('./authService');

// Le rôle et les droits sont relus en base, jamais pris dans le token (valable 7 jours) :
// un changement de rôle, une désactivation ou un retrait de délégation s'applique sans
// reconnexion. Un cache court évite un aller-retour Supabase (~150 ms) par requête ;
// toute modification d'un compte doit appeler invalidateUser.
const CACHE_TTL_MS = 30_000;
const cache = new Map();
// Empreinte du mot de passe enregistré (comparée à celle du jeton), même durée et même invalidation.
const stamps = new Map();

/**
 * Utilisateur actif correspondant à l'id du token, ou null s'il est désactivé ou supprimé.
 * @param {number} id
 */
async function getActiveUser(id) {
  const cached = cache.get(id);
  if (cached && cached.expiresAt > Date.now()) return cached.user;

  const found = await userModel.findById(id);
  const user = found && found.is_active === true ? found : null;
  cache.set(id, { user, expiresAt: Date.now() + CACHE_TTL_MS });
  return user;
}

/**
 * Empreinte du mot de passe actuel du compte (null s'il est introuvable). Le hash ne quitte jamais ce module.
 * @param {number} id
 */
async function getPasswordStamp(id) {
  const cached = stamps.get(id);
  if (cached && cached.expiresAt > Date.now()) return cached.stamp;

  const stamp = passwordStamp(await userModel.findPasswordHash(id));
  stamps.set(id, { stamp, expiresAt: Date.now() + CACHE_TTL_MS });
  return stamp;
}

function invalidateUser(id) {
  cache.delete(id);
  stamps.delete(id);
}

function clearUserCache() {
  cache.clear();
  stamps.clear();
}

module.exports = { getActiveUser, getPasswordStamp, invalidateUser, clearUserCache, CACHE_TTL_MS };
