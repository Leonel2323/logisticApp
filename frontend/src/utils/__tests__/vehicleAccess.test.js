import { describe, expect, it } from 'vitest';
import {
  canAssignDriver,
  canDeleteVehicle,
  canEditVehicle,
  canEndMission,
  canManageMaintenance,
  deleteBlockedHint,
  deleteBlockedReason,
  driverChangeBlockedReason,
  maintenanceBlockedReason,
} from '../vehicleAccess';

const can = (...permissions) => (permission) => permissions.includes(permission);
const VEHICLE = { id: 7, status: 'disponible', driver_id: null, has_movements: false, has_fuel_transactions: false };

describe('vehicleAccess', () => {
  it('opens edition and driver assignment to the matching permissions only', () => {
    expect(canEditVehicle(can('vehicles:update'))).toBe(true);
    expect(canEditVehicle(can('vehicles:read'))).toBe(false);
    expect(canAssignDriver(can('vehicles:assign'))).toBe(true);
    expect(canAssignDriver(can('vehicles:update'))).toBe(false);
    expect(canEndMission(can('vehicles:end_mission'))).toBe(true);
    expect(canEndMission(can('vehicles:update'))).toBe(false);
    expect(canManageMaintenance(can('vehicles:update'))).toBe(true);
    expect(canManageMaintenance(can('vehicles:end_mission'))).toBe(false);
  });

  it('explains why a vehicle cannot go into maintenance, like the server', () => {
    expect(maintenanceBlockedReason(VEHICLE)).toBeNull();
    expect(maintenanceBlockedReason({ ...VEHICLE, status: 'en_mission' })).toBe(
      'Ce véhicule est en mission : terminez la mission avant de le mettre en maintenance.'
    );
  });

  it('explains why a vehicle cannot be deleted, like the server', () => {
    expect(deleteBlockedReason(VEHICLE)).toBeNull();
    expect(deleteBlockedReason({ ...VEHICLE, status: 'en_mission' })).toBe(
      'Ce véhicule est en mission : terminez la mission avant de le supprimer.'
    );
    expect(deleteBlockedReason({ ...VEHICLE, has_movements: true })).toBe(
      "Ce véhicule figure dans l'historique des conteneurs, qui doit être conservé."
    );
    expect(deleteBlockedReason({ ...VEHICLE, has_fuel_transactions: true })).toBe(
      'Ce véhicule a des transactions de carburant enregistrées.'
    );
  });

  it('summarizes the blocking reason for a tooltip', () => {
    expect(deleteBlockedHint(VEHICLE)).toBeNull();
    expect(deleteBlockedHint({ ...VEHICLE, status: 'en_mission' })).toBe('Suppression impossible : véhicule en mission');
    expect(deleteBlockedHint({ ...VEHICLE, has_movements: true })).toBe('Suppression impossible : historique de missions');
    expect(deleteBlockedHint({ ...VEHICLE, has_fuel_transactions: true })).toBe('Suppression impossible : transactions de carburant');
  });

  it('offers deletion only with the permission and without blocking reason', () => {
    expect(canDeleteVehicle(can('vehicles:delete'), VEHICLE)).toBe(true);
    expect(canDeleteVehicle(can('vehicles:update'), VEHICLE)).toBe(false);
    expect(canDeleteVehicle(can('vehicles:delete'), { ...VEHICLE, has_movements: true })).toBe(false);
  });

  it('blocks a driver change only while a driver is on a mission', () => {
    expect(driverChangeBlockedReason(VEHICLE)).toBeNull();
    expect(driverChangeBlockedReason({ ...VEHICLE, status: 'en_mission' })).toBeNull();
    expect(driverChangeBlockedReason({ ...VEHICLE, status: 'en_mission', driver_id: 12 })).toBe(
      'Ce véhicule est en mission : son chauffeur ne peut pas changer avant la fin de la mission.'
    );
  });
});
