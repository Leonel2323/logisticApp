// Droits sur un conteneur, alignés sur le serveur (containerService, permissions) :
// les boutons ne s'affichent que pour qui peut agir ; le serveur reste juge (403).

/**
 * Modification : admin et supervisor (containers:update_any) sur tout conteneur ;
 * l'operator seulement sur les conteneurs qu'il a créés et qui ne sont pas encore traités.
 * @param {(permission: string) => boolean} can
 * @param {{ id: number }|null} user
 * @param {{ created_by: number|null, is_processed: boolean }} container
 */
export function canEditContainer(can, user, container) {
  if (!can('containers:update')) return false;
  if (can('containers:update_any')) return true;
  return Boolean(user) && container.created_by === user.id && !container.is_processed;
}

/**
 * Suppression proposée : permission, et aucun historique (un conteneur traité a un
 * mouvement, que le serveur refuse de perdre).
 */
export function canDeleteContainer(can, container) {
  // has_movements : un traitement annulé laisse son mouvement dans l'historique.
  return can('containers:delete') && !container.is_processed && !container.has_movements;
}
