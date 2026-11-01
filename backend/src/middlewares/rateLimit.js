const { failure } = require('../utils/apiResponse');

// Limiteur de débit en mémoire, par adresse IP et par fenêtre fixe : pour les routes publiques (lien de
// partage d'un bon, vérification d'un bon), où personne n'est connecté. Il freine l'essai de jetons ou
// de codes au hasard. Une instance du serveur = une mémoire : suffisant pour un serveur unique ; derrière
// plusieurs instances, il faudrait un magasin partagé.
//
// La table est bornée : au-delà de MAX_TRACKED adresses, les fenêtres échues sont purgées, puis, si elle est
// encore pleine, la plus ancienne est retirée (jamais de croissance sans limite).

const MAX_TRACKED = 10000;

/**
 * @param {{ max: number, windowMs: number, message?: string, now?: () => number, key?: (req) => string }} options
 *   key : ce qui est compté (par défaut l'adresse IP ; par ex. le compte visé par une connexion).
 */
function rateLimit({
  max,
  windowMs,
  message = 'Trop de requêtes : patientez un instant, puis réessayez.',
  now = Date.now,
  key: keyOf = (req) => req.ip,
}) {
  const hits = new Map();

  function purge(at) {
    for (const [key, entry] of hits) {
      if (entry.resetAt <= at) hits.delete(key);
    }
    if (hits.size >= MAX_TRACKED) hits.delete(hits.keys().next().value);
  }

  function limiter(req, res, next) {
    const at = now();
    const key = keyOf(req) || 'inconnue';
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= at) {
      if (!entry && hits.size >= MAX_TRACKED) purge(at);
      entry = { count: 0, resetAt: at + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    const remaining = Math.max(0, max - entry.count);
    res.set('RateLimit-Limit', String(max));
    res.set('RateLimit-Remaining', String(remaining));
    res.set('RateLimit-Reset', String(Math.ceil((entry.resetAt - at) / 1000)));

    if (entry.count > max) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - at) / 1000))));
      return failure(res, message, 429);
    }
    return next();
  }

  limiter.size = () => hits.size;
  return limiter;
}

module.exports = { rateLimit, MAX_TRACKED };
