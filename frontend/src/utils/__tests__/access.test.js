import { describe, expect, it } from 'vitest';
import { describeAccess, initials, ROLE_LABELS, roleLabel } from '../access';

describe('roleLabel', () => {
  it('names the four roles in French', () => {
    expect(ROLE_LABELS).toEqual({ admin: 'Administrateur', supervisor: 'Superviseur', operator: 'Opérateur', viewer: 'Lecteur' });
    expect(roleLabel('viewer')).toBe('Lecteur');
    expect(roleLabel('inconnu')).toBe('Rôle inconnu');
    expect(roleLabel(undefined)).toBe('Rôle inconnu');
  });
});

describe('initials', () => {
  it('takes the first letter of the first two words', () => {
    expect(initials('Jean-Paul Mbarga Ngono')).toBe('JM');
    expect(initials('  admin  ')).toBe('A');
    expect(initials('')).toBe('?');
    expect(initials(undefined)).toBe('?');
  });
});

describe('describeAccess', () => {
  it('groups the permissions by resource, in a stable order, in plain French', () => {
    expect(
      describeAccess(['containers:process', 'bookings:read', 'containers:read', 'containers:create', 'cash:read', 'imports:create'])
    ).toEqual([
      { resource: 'bookings', label: 'Bookings', actions: ['consulter'] },
      { resource: 'containers', label: 'Conteneurs', actions: ['consulter', 'créer', 'marquer traité'] },
      { resource: 'imports', label: 'Import de fichiers', actions: ['importer'] },
      { resource: 'cash', label: 'Caisse', actions: ['consulter'] },
    ]);
  });

  it('names the fuel anomaly review', () => {
    expect(describeAccess(['fuel:read', 'fuel:anomalies'])).toEqual([
      { resource: 'fuel', label: 'Carburant', actions: ['consulter', 'voir les anomalies'] },
    ]);
  });

  it('ignores unknown permissions and handles an empty list', () => {
    expect(describeAccess(['robots:fly'])).toEqual([]);
    expect(describeAccess(undefined)).toEqual([]);
  });
});
