// Droits et refus sur un chauffeur, alignés sur le serveur (permissions, driverModel) :
// les actions ne s'affichent que pour qui peut agir, et un refus prévisible est expliqué
// avant l'envoi. Le serveur reste juge (403, 409).

/** @param {(permission: string) => boolean} can */
export const canEditDriver = (can) => can('drivers:update');

/** Affecter ou retirer un véhicule : admin et supervisor (drivers:assign). */
export const canAssignVehicle = (can) => can('drivers:assign');

/**
 * Raison pour laquelle le serveur refusera la suppression (409), ou null.
 * @param {{ vehicle?: { plate_number: string }|null, has_movements?: boolean }} driver
 */
export function deleteBlockedReason(driver) {
  if (driver.vehicle) {
    return `Ce chauffeur conduit le véhicule ${driver.vehicle.plate_number} : retirez-le d'abord de ce véhicule.`;
  }
  // Tout mouvement compte, même annulé : il reste dans l'historique.
  if (driver.has_movements) return "Ce chauffeur figure dans l'historique des conteneurs, qui doit être conservé.";
  return null;
}

/** Même refus, en quelques mots (infobulle d'une ligne de tableau), ou null. */
export function deleteBlockedHint(driver) {
  if (driver.vehicle) return 'Suppression impossible : conduit un véhicule';
  if (driver.has_movements) return 'Suppression impossible : historique de missions';
  return null;
}

/** Un chauffeur inactif ne reçoit plus de véhicule (409) : on le dit avant. */
export function assignBlockedReason(driver) {
  return driver.status === 'inactif' ? 'Ce chauffeur est inactif : réactivez-le avant de lui affecter un véhicule.' : null;
}

/**
 * En mission, le véhicule ne peut pas perdre son chauffeur (409). Un chauffeur sans
 * véhicule n'a rien à retirer.
 */
export function unassignBlockedReason(driver) {
  return driver.vehicle?.status === 'en_mission'
    ? `Le véhicule ${driver.vehicle.plate_number} est en mission : son chauffeur ne peut pas changer avant la fin de la mission.`
    : null;
}
