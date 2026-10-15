// Étape 1 des notifications : les lectures étaient gardées par le navigateur. Depuis l'étape 2
// elles sont en base ; ce module ne sert plus qu'à les reprendre une fois (envoyées au serveur,
// puis effacées) pour que rien de ce qui avait été lu ne redevienne non lu.
// localStorage peut être indisponible (navigation privée, stockage bloqué) : tout est protégé.

const PREFIX = 'sobro.notifications.lues.';
const keyOf = (userId) => `${PREFIX}${userId}`;

/** Lectures laissées par l'étape 1 pour ce compte (liste vide si aucune ou illisible). */
export function legacyReadIds(userId) {
  if (userId == null) return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(keyOf(userId)) ?? '[]');
    return Array.isArray(parsed) ? [...new Set(parsed.filter((id) => typeof id === 'string'))] : [];
  } catch {
    return [];
  }
}

/** Efface les lectures de l'étape 1 une fois reprises par le serveur. */
export function clearLegacyReadIds(userId) {
  if (userId == null) return;
  try {
    window.localStorage.removeItem(keyOf(userId));
  } catch {
    // Stockage indisponible : rien à effacer.
  }
}
