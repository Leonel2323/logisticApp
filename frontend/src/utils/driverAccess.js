// Droits et refus sur un chauffeur, alignés sur le serveur (permissions, driverModel) :
// les actions ne s'affichent que pour qui peut agir, et un refus prévisible est expliqué
// avant l'envoi. Le serveur reste juge (403, 409).

import { AUTO_STATUS_REASON, statusReasonLabel } from './driverTypes';
import { formatDate } from './date';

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

/** Mettre hors service ou remettre en service : comme modifier la fiche (drivers:update). */
export const canChangeDriverStatus = (can) => can('drivers:update');

/** Un chauffeur hors service (motif choisi ou permis échu) ne reçoit plus de véhicule (409) : on le dit avant. */
export function assignBlockedReason(driver) {
  if (driver.status !== 'inactif') return null;
  if (driver.status_reason === AUTO_STATUS_REASON) return "Le permis de ce chauffeur a expiré : il est hors service jusqu'à son renouvellement.";
  const reason = statusReasonLabel(driver);
  return `Ce chauffeur est hors service${reason ? ` (${reason})` : ''} : remettez-le en service avant de lui affecter un véhicule.`;
}

/** Même refus, en quelques mots (infobulle d'une ligne de tableau), ou null. */
export function assignBlockedHint(driver) {
  if (driver.status !== 'inactif') return null;
  const reason = statusReasonLabel(driver);
  return `Affectation impossible : hors service${reason ? ` (${reason})` : ''}`;
}

/** Pendant une mission, le chauffeur ne peut pas être arrêté (409) : la mission se termine d'abord. */
export function deactivateBlockedReason(driver) {
  return driver.vehicle?.status === 'en_mission'
    ? `En mission avec le véhicule ${driver.vehicle.plate_number} : terminez la mission avant de le mettre hors service.`
    : null;
}

/** Permis échu : le renouvellement passe avant la remise en service (409). */
export function reactivateBlockedReason(driver) {
  return driver.permit_status === 'expired' && driver.permit_expiry
    ? `Son permis a expiré le ${formatDate(driver.permit_expiry.slice(0, 10))} : enregistrez d'abord le permis renouvelé (Modifier).`
    : null;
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
