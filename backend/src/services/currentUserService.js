const userModel = require('../models/userModel');

// Le rôle et les droits sont relus en base, jamais pris dans le token (valable 7 jours) :
// un changement de rôle, une désactivation ou un retrait de délégation s'applique sans
// reconnexion. Un cache court évite un aller-retour Supabase (~150 ms) par requête ;
// toute modification d'un compte doit appeler invalidateUser.
const CACHE_TTL_MS = 30_000;
const cache = new Map();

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

function invalidateUser(id) {
  cache.delete(id);
}

function clearUserCache() {
  cache.clear();
}

module.exports = { getActiveUser, invalidateUser, clearUserCache, CACHE_TTL_MS };
