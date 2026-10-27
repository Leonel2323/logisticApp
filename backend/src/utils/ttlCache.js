// Cache en mémoire à durée de vie fixe, pour les indicateurs du tableau de bord.
// - un calcul à la fois par clé : des appels simultanés partagent la même promesse ;
// - un échec n'est jamais gardé : l'appel suivant recalcule ;
// - nombre d'entrées borné (les clés dépendent de l'utilisateur) : les expirées partent d'abord,
//   puis les plus anciennes ;
// - chaque appelant reçoit sa propre copie : modifier un résultat ne touche pas au cache.
// Le cache est propre au processus : plusieurs instances du serveur ont chacune le leur.

function createTtlCache({ ttlMs, maxEntries, now = () => Date.now() }) {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new Error('La durée de vie du cache doit être positive.');
  if (!Number.isInteger(maxEntries) || maxEntries < 1) throw new Error("Le nombre d'entrées du cache doit être un entier positif.");

  const entries = new Map(); // clé → { value, computedAt, expiresAt }
  const pending = new Map(); // clé → promesse du calcul en cours

  const copy = ({ value, computedAt }) => ({ value: structuredClone(value), computedAt });

  function store(key, value) {
    const time = now();
    for (const [other, entry] of entries) {
      if (entry.expiresAt <= time) entries.delete(other);
    }
    entries.delete(key);
    while (entries.size >= maxEntries) entries.delete(entries.keys().next().value);
    const entry = { value, computedAt: new Date(time).toISOString(), expiresAt: time + ttlMs };
    entries.set(key, entry);
    return entry;
  }

  /**
   * Valeur de `key`, calculée par `loader` si elle manque ou si elle a expiré.
   * `fresh` : recalcule même une entrée valide (bouton « Actualiser ») ; un calcul déjà en cours
   * est partagé, jamais doublé.
   * @returns {Promise<{ value: *, computedAt: string }>} computedAt : ISO 8601 du calcul.
   */
  async function get(key, loader, { fresh = false } = {}) {
    const cached = entries.get(key);
    if (!fresh && cached && cached.expiresAt > now()) return copy(cached);

    let running = pending.get(key);
    if (!running) {
      // Le calcul démarre tout de suite (async) ; une erreur levée par `loader` devient un rejet.
      running = (async () => store(key, await loader()))().finally(() => pending.delete(key));
      pending.set(key, running);
    }
    return copy(await running);
  }

  return {
    get,
    size: () => entries.size,
    clear() {
      entries.clear();
      pending.clear();
    },
  };
}

module.exports = { createTtlCache };
