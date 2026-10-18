// Libellés des rôles et des droits, pour les écrans « Mon profil » et « Accès refusé ».
// Les droits viennent toujours de /auth/me : ce fichier ne fait que les traduire.

export const ROLE_LABELS = {
  admin: 'Administrateur',
  supervisor: 'Superviseur',
  operator: 'Opérateur',
  viewer: 'Lecteur',
};

export function roleLabel(role) {
  return ROLE_LABELS[role] ?? 'Rôle inconnu';
}

/** Initiales (deux au plus) pour l'avatar : « Jean-Paul Mbarga » → « JM ». */
export function initials(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  return words
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('');
}

// Ordre d'affichage des ressources et libellé de chaque action, en français courant.
const RESOURCES = [
  ['bookings', 'Bookings'],
  ['containers', 'Conteneurs'],
  ['imports', 'Import de fichiers'],
  ['clients', 'Clients'],
  ['vehicles', 'Véhicules'],
  ['drivers', 'Chauffeurs'],
  ['fuel', 'Carburant'],
  ['sales', 'Ventes'],
  ['cash', 'Caisse'],
  ['expenses', 'Dépenses'],
  ['users', 'Comptes utilisateurs'],
  ['audit', "Journal d'audit"],
  ['movements', 'Mouvements de conteneurs'],
  ['accounts', 'Plan comptable'],
  ['embeddings', 'Base du chatbot'],
];

const ACTIONS = [
  ['read', 'consulter'],
  ['create', 'créer'],
  ['update', 'modifier'],
  ['update_any', 'modifier ceux des autres'],
  ['delete', 'supprimer'],
  ['process', 'marquer traité'],
  ['unprocess', 'annuler un traitement'],
  ['reverse', 'contre-passer'],
  ['anomalies', 'voir les anomalies'],
];

/**
 * Regroupe les permissions par ressource, dans un ordre stable.
 * @param {string[]} permissions - ex. ['bookings:read', 'containers:process']
 * @returns {{ resource: string, label: string, actions: string[] }[]}
 */
export function describeAccess(permissions = []) {
  const granted = new Set(permissions ?? []);
  return RESOURCES.map(([resource, label]) => ({
    resource,
    label,
    actions: ACTIONS.filter(([action]) => granted.has(`${resource}:${action}`)).map(([, text]) =>
      // Import de fichiers : une seule action, plus parlante au verbe.
      resource === 'imports' ? 'importer' : text
    ),
  })).filter(({ actions }) => actions.length > 0);
}
