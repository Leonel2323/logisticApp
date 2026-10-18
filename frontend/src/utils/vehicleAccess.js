// Droits et refus sur un véhicule, alignés sur le serveur (permissions, vehicleModel) :
// les actions ne s'affichent que pour qui peut agir, et un refus prévisible est expliqué
// avant l'envoi. Le serveur reste juge (403, 409).

/** @param {(permission: string) => boolean} can */
export const canEditVehicle = (can) => can('vehicles:update');

/** Affecter ou retirer un chauffeur : admin et supervisor (vehicles:assign). */
export const canAssignDriver = (can) => can('vehicles:assign');

/** Terminer la mission en cours : admin, supervisor et operator (vehicles:end_mission). */
export const canEndMission = (can) => can('vehicles:end_mission');

/** Entrée et fin de maintenance, rattachement d'une ancienne remorque : comme une modification. */
export const canManageMaintenance = (can) => can('vehicles:update');

/** Raison pour laquelle le serveur refusera l'entrée en maintenance (409), ou null. */
export function maintenanceBlockedReason(vehicle) {
  if (vehicle.status === 'en_mission') return 'Ce véhicule est en mission : terminez la mission avant de le mettre en maintenance.';
  return null;
}

/**
 * Raison pour laquelle le serveur refusera la suppression (409), ou null.
 * @param {{ status: string, has_movements?: boolean, has_fuel_transactions?: boolean }} vehicle
 */
export function deleteBlockedReason(vehicle) {
  if (vehicle.status === 'en_mission') {
    return 'Ce véhicule est en mission : terminez la mission avant de le supprimer.';
  }
  // Tout mouvement compte, même annulé : il reste dans l'historique.
  if (vehicle.has_movements) return "Ce véhicule figure dans l'historique des conteneurs, qui doit être conservé.";
  if (vehicle.has_fuel_transactions) return 'Ce véhicule a des transactions de carburant enregistrées.';
  return null;
}

/** Même refus, en quelques mots (infobulle d'une ligne de tableau), ou null. */
export function deleteBlockedHint(vehicle) {
  if (vehicle.status === 'en_mission') return 'Suppression impossible : véhicule en mission';
  if (vehicle.has_movements) return 'Suppression impossible : historique de missions';
  if (vehicle.has_fuel_transactions) return 'Suppression impossible : transactions de carburant';
  return null;
}

export const canDeleteVehicle = (can, vehicle) => can('vehicles:delete') && !deleteBlockedReason(vehicle);

/**
 * En mission, le chauffeur présent ne peut être ni retiré ni remplacé (409) ; un véhicule en
 * mission sans chauffeur peut en recevoir un.
 */
export function driverChangeBlockedReason(vehicle) {
  return vehicle.status === 'en_mission' && vehicle.driver_id
    ? 'Ce véhicule est en mission : son chauffeur ne peut pas changer avant la fin de la mission.'
    : null;
}
