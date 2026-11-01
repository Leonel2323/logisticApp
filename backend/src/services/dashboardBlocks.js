// Mécanique commune des tableaux de bord : un bloc = des clés de réponse, la permission qui les
// ouvre et leur calcul. Seuls les blocs que l'utilisateur peut lire sont calculés ; le cache ne
// contient que des blocs (jamais une réponse entière), si bien qu'un utilisateur ne reçoit jamais
// le bloc d'un autre rôle.
const { hasPermission } = require('../config/permissions');
const { createTtlCache } = require('../utils/ttlCache');
const { CACHE_TTL_MS, CACHE_MAX_ENTRIES } = require('../constants/dashboard');

const cache = createTtlCache({ ttlMs: CACHE_TTL_MS, maxEntries: CACHE_MAX_ENTRIES });

/**
 * Un bloc : les clés qu'il alimente (une permission chacune), ce qui fait varier son résultat
 * (`periodic` : la période) et son calcul. `load` renvoie un objet { clé: valeur }.
 * `cached: false` : toujours recalculé (ex. facturation : un encaissement doit se voir aussitôt).
 */
const block = (keys, permissions, { periodic = false, cached = true, load }) => ({ keys, permission: permissions[keys[0]], periodic, cached, load });

/**
 * Calcule (ou relit du cache) les blocs que l'utilisateur peut lire. Les blocs partent ensemble.
 * - `namespace` sépare les tableaux de bord qui ont des clés de même nom ;
 * - `fresh` recalcule malgré le cache (bouton « Actualiser ») ;
 * - `tolerant` : un bloc en échec ne fait pas échouer les autres ; ses clés valent null et sont
 *   listées dans `failed` (l'écran affiche « indisponible » à leur place).
 * @returns {Promise<{ values: Object, computedAt: string[], failed: string[] }>}
 */
async function runBlocks(blocks, user, period, today, { namespace = '', fresh = false, tolerant = false } = {}) {
  const allowed = blocks.filter(({ permission }) => hasPermission(user, permission));
  const settled = await Promise.allSettled(
    allowed.map(({ keys, periodic, cached, load }) => {
      const scope = periodic ? `${period.date_from}:${period.date_to}` : '-';
      return cache.get(`${namespace}${keys.join('+')}|${scope}|${today}`, load, { fresh: fresh || !cached });
    })
  );

  const values = {};
  const computedAt = [];
  const failed = [];
  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      Object.assign(values, result.value.value);
      computedAt.push(result.value.computedAt);
      return;
    }
    if (!tolerant) throw result.reason;
    const { keys } = allowed[index];
    console.error('[tableau de bord] bloc indisponible :', keys.join(', '), result.reason?.message ?? result.reason);
    keys.forEach((key) => {
      values[key] = null;
      failed.push(key);
    });
  });
  return { values, computedAt, failed };
}

/** Heure du plus ancien calcul ; à défaut de bloc (aucun droit), maintenant. */
const oldest = (times) => (times.length === 0 ? new Date().toISOString() : times.reduce((a, b) => (a < b ? a : b)));

/**
 * Valeur partagée par plusieurs blocs (ex. seuils des Paramètres), gardée dans le même cache, avec la même
 * durée et le même « Actualiser » (`fresh`) que les blocs. Des appels simultanés partagent un seul calcul.
 */
async function cachedValue(key, load, { fresh = false } = {}) {
  const { value } = await cache.get(`valeur:${key}`, load, { fresh });
  return value;
}

/** Vide le cache (tests, et toute évolution qui devrait être visible tout de suite). */
function clearCache() {
  cache.clear();
}

module.exports = { block, runBlocks, oldest, cachedValue, clearCache };
