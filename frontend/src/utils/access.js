import i18n from '../i18n';

// Libellés des rôles et des droits, pour les écrans « Mon profil » et « Accès refusé ».
// Les droits viennent toujours de /auth/me : ce fichier ne fait que les traduire, dans la langue en
// cours (common.json). Un composant qui les affiche s'abonne à la langue (useTranslation) pour se
// redessiner quand elle change.

/** Les quatre rôles, dans l'ordre d'affichage (mêmes valeurs que le serveur). */
export const ROLE_VALUES = Object.freeze(['admin', 'supervisor', 'operator', 'viewer']);

export function roleLabel(role) {
  return ROLE_VALUES.includes(role) ? i18n.t(`common:roles.${role}`) : i18n.t('common:roles.unknown');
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

// Ordre d'affichage des ressources et des actions ; leurs libellés sont dans common.json (access.*).
const RESOURCES = [
  'bookings',
  'containers',
  'imports',
  'clients',
  'vehicles',
  'drivers',
  'fuel',
  'sales',
  'cash',
  'expenses',
  'users',
  'audit',
  'movements',
  'accounts',
  'embeddings',
];

const ACTIONS = ['read', 'create', 'update', 'update_any', 'delete', 'process', 'unprocess', 'reverse', 'anomalies'];

/**
 * Regroupe les permissions par ressource, dans un ordre stable.
 * @param {string[]} permissions - ex. ['bookings:read', 'containers:process']
 * @returns {{ resource: string, label: string, actions: string[] }[]}
 */
export function describeAccess(permissions = []) {
  const granted = new Set(permissions ?? []);
  return RESOURCES.map((resource) => ({
    resource,
    label: i18n.t(`common:access.resources.${resource}`),
    actions: ACTIONS.filter((action) => granted.has(`${resource}:${action}`)).map((action) =>
      // Import de fichiers : une seule action, plus parlante au verbe.
      resource === 'imports' ? i18n.t('common:access.importAction') : i18n.t(`common:access.actions.${action}`)
    ),
  })).filter(({ actions }) => actions.length > 0);
}
