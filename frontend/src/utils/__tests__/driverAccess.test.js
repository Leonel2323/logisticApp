import { describe, expect, it } from 'vitest';
import {
  assignBlockedReason,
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
  it('blocks an inactive driver only', () => {
    expect(assignBlockedReason({ status: 'inactif' })).toBe('Ce chauffeur est inactif : réactivez-le avant de lui affecter un véhicule.');
    expect(assignBlockedReason({ status: 'actif' })).toBeNull();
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
