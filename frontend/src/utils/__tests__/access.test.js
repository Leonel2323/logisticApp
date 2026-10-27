import { describe, expect, it } from 'vitest';
import { setLanguage } from '../../i18n';
import { describeAccess, initials, ROLE_VALUES, roleLabel } from '../access';

describe('roleLabel', () => {
  it('names the four roles in French', () => {
    expect(ROLE_VALUES).toEqual(['admin', 'supervisor', 'operator', 'viewer']);
    expect(ROLE_VALUES.map(roleLabel)).toEqual(['Administrateur', 'Superviseur', 'Opérateur', 'Lecteur']);
    expect(roleLabel('viewer')).toBe('Lecteur');
    expect(roleLabel('inconnu')).toBe('Rôle inconnu');
    expect(roleLabel(undefined)).toBe('Rôle inconnu');
  });

  it('names them in English when the language is English', async () => {
    await setLanguage('en');

    expect(ROLE_VALUES.map(roleLabel)).toEqual(['Administrator', 'Supervisor', 'Operator', 'Viewer']);
    expect(roleLabel('inconnu')).toBe('Unknown role');
  });

  it('never reads a label from the prototype', () => {
    expect(roleLabel('constructor')).toBe('Rôle inconnu');
    expect(roleLabel('__proto__')).toBe('Rôle inconnu');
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

describe('describeAccess in English', () => {
  it('translates the modules and the actions, in the same stable order', async () => {
    await setLanguage('en');

    expect(describeAccess(['containers:process', 'bookings:read', 'containers:read', 'imports:create', 'cash:read'])).toEqual([
      { resource: 'bookings', label: 'Bookings', actions: ['view'] },
      { resource: 'containers', label: 'Containers', actions: ['view', 'mark as processed'] },
      { resource: 'imports', label: 'File import', actions: ['import'] },
      { resource: 'cash', label: 'Cash', actions: ['view'] },
    ]);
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
