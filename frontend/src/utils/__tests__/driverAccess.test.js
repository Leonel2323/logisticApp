import { describe, expect, it } from 'vitest';
import {
  assignBlockedHint,
  assignBlockedReason,
  canChangeDriverStatus,
  deactivateBlockedReason,
  reactivateBlockedReason,
  canAssignVehicle,
  canEditDriver,
  deleteBlockedHint,
  deleteBlockedReason,
  unassignBlockedReason,
} from '../driverAccess';

const can = (...permissions) => (permission) => permissions.includes(permission);

describe('permissions', () => {
  it('edit follows drivers:update, assign follows drivers:assign', () => {
    expect(canEditDriver(can('drivers:update'))).toBe(true);
    expect(canEditDriver(can('drivers:read'))).toBe(false);
    expect(canAssignVehicle(can('drivers:assign'))).toBe(true);
    expect(canAssignVehicle(can('drivers:update'))).toBe(false);
  });
});

describe('deleteBlockedReason / deleteBlockedHint', () => {
  it('explains a driver who drives a vehicle', () => {
    const driver = { vehicle: { plate_number: 'TRSRLT0018' }, has_movements: true };

    expect(deleteBlockedReason(driver)).toBe("Ce chauffeur conduit le véhicule TRSRLT0018 : retirez-le d'abord de ce véhicule.");
    expect(deleteBlockedHint(driver)).toBe('Suppression impossible : conduit un véhicule');
  });

  it('explains a driver with a mission history, cancelled movements included', () => {
    const driver = { vehicle: null, has_movements: true };

    expect(deleteBlockedReason(driver)).toBe("Ce chauffeur figure dans l'historique des conteneurs, qui doit être conservé.");
    expect(deleteBlockedHint(driver)).toBe('Suppression impossible : historique de missions');
  });

  it('allows a free driver without history', () => {
    expect(deleteBlockedReason({ vehicle: null, has_movements: false })).toBeNull();
    expect(deleteBlockedHint({ vehicle: null })).toBeNull();
  });
});

describe('assignBlockedReason', () => {
  it('blocks a driver out of service, naming the reason', () => {
    expect(assignBlockedReason({ status: 'inactif', status_reason: 'conge' })).toBe(
      'Ce chauffeur est hors service (Congé) : remettez-le en service avant de lui affecter un véhicule.'
    );
    expect(assignBlockedReason({ status: 'inactif', status_reason: 'permis_expire' })).toBe(
      "Le permis de ce chauffeur a expiré : il est hors service jusqu'à son renouvellement."
    );
    expect(assignBlockedReason({ status: 'actif' })).toBeNull();
  });

  it('gives a short hint for a table row', () => {
    expect(assignBlockedHint({ status: 'inactif', status_reason: 'accident' })).toBe('Affectation impossible : hors service (Accident)');
    expect(assignBlockedHint({ status: 'actif' })).toBeNull();
  });
});

describe('status changes', () => {
  it('follow drivers:update', () => {
    expect(canChangeDriverStatus(can('drivers:update'))).toBe(true);
    expect(canChangeDriverStatus(can('drivers:assign'))).toBe(false);
  });

  it('cannot put out of service a driver whose vehicle is on a mission', () => {
    expect(deactivateBlockedReason({ vehicle: { plate_number: 'TRSRLT0018', status: 'en_mission' } })).toBe(
      'En mission avec le véhicule TRSRLT0018 : terminez la mission avant de le mettre hors service.'
    );
    expect(deactivateBlockedReason({ vehicle: { plate_number: 'TRSRLT0018', status: 'disponible' } })).toBeNull();
    expect(deactivateBlockedReason({ vehicle: null })).toBeNull();
  });

  it('cannot put back in service a driver whose permit has expired: renew it first', () => {
    expect(reactivateBlockedReason({ permit_expiry: '2026-10-01', permit_status: 'expired' })).toBe(
      "Son permis a expiré le 01/10/2026 : enregistrez d'abord le permis renouvelé (Modifier)."
    );
    expect(reactivateBlockedReason({ permit_expiry: '2027-10-01', permit_status: 'valid' })).toBeNull();
  });
});

describe('unassignBlockedReason', () => {
  it('blocks the removal while the vehicle is on a mission', () => {
    expect(unassignBlockedReason({ vehicle: { plate_number: 'TRSRLT0018', status: 'en_mission' } })).toBe(
      'Le véhicule TRSRLT0018 est en mission : son chauffeur ne peut pas changer avant la fin de la mission.'
    );
  });

  it('lets the vehicle go otherwise, or when there is none', () => {
    expect(unassignBlockedReason({ vehicle: { plate_number: 'TRSRLT0018', status: 'disponible' } })).toBeNull();
    expect(unassignBlockedReason({ vehicle: null })).toBeNull();
  });
});
