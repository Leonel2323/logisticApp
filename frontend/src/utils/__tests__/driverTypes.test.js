import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DRIVER_STATUS,
  DRIVER_STATUS_COLORS,
  DRIVER_STATUS_DOTS,
  DRIVER_STATUS_LABELS,
  DRIVER_STATUS_OPTIONS,
  DRIVER_STATUS_VALUES,
  PERMIT_CATEGORY_OPTIONS,
  PERMIT_CATEGORY_VALUES,
  PERMIT_FILTER_VALUES,
  PERMIT_MAX_YEARS,
  driverCreatedMessage,
  driverFullName,
} from '../driverTypes';

// Les valeurs doivent rester celles du serveur (backend/src/constants/drivers.js).
const BACKEND = readFileSync(resolve(__dirname, '../../../../backend/src/constants/drivers.js'), 'utf8');
const backendList = (name) =>
  BACKEND.match(new RegExp(`${name} = Object\\.freeze\\(\\[([^\\]]+)\\]`))[1]
    .match(/'([^']+)'/g)
    .map((value) => value.slice(1, -1));

describe('driver constants', () => {
  it('match the server values, in the same order', () => {
    expect(DRIVER_STATUS_VALUES).toEqual(backendList('DRIVER_STATUSES'));
    expect(PERMIT_CATEGORY_VALUES).toEqual(backendList('PERMIT_CATEGORIES'));
    expect(BACKEND).toContain(`DEFAULT_DRIVER_STATUS = '${DEFAULT_DRIVER_STATUS}'`);
    expect(BACKEND).toContain(`EXPIRY_MAX_YEARS = ${PERMIT_MAX_YEARS};`);
  });

  it('label statuses and categories in French', () => {
    expect(DRIVER_STATUS_OPTIONS).toEqual([
      { value: 'actif', label: 'Actif' },
      { value: 'inactif', label: 'Inactif' },
    ]);
    expect(DRIVER_STATUS_LABELS.inactif).toBe('Inactif');
    expect(PERMIT_CATEGORY_OPTIONS.map((option) => option.label)).toEqual([
      'Catégorie A',
      'Catégorie B',
      'Catégorie C',
      'Catégorie D',
      'Catégorie E',
    ]);
  });

  it('colors and dots every status', () => {
    DRIVER_STATUS_VALUES.forEach((status) => {
      expect(DRIVER_STATUS_COLORS[status]).toBeTruthy();
      expect(DRIVER_STATUS_DOTS[status]).toBeTruthy();
    });
  });

  it('offers the two permit alert filters', () => {
    expect(PERMIT_FILTER_VALUES).toEqual(['expired', 'expiring']);
  });
});

describe('driverFullName', () => {
  it('prefers the full name of the API, otherwise joins first and last name', () => {
    expect(driverFullName({ full_name: 'Jean Mbarga', first_name: 'X', last_name: 'Y' })).toBe('Jean Mbarga');
    expect(driverFullName({ first_name: 'Jean', last_name: 'Mbarga' })).toBe('Jean Mbarga');
    expect(driverFullName({ last_name: 'Mbarga' })).toBe('Mbarga');
    expect(driverFullName(null)).toBe('');
  });
});

describe('driverCreatedMessage', () => {
  const driver = { first_name: 'Jean', last_name: 'Mbarga', permit_status: 'valid', permit_days_left: 259 };

  it('confirms the creation', () => {
    expect(driverCreatedMessage(driver)).toBe('Chauffeur « Jean Mbarga » créé.');
    expect(driverCreatedMessage(null)).toBe('Chauffeur créé.');
  });

  it('warns at once when the permit expires within 30 days', () => {
    expect(driverCreatedMessage({ ...driver, permit_status: 'expiring', permit_days_left: 16 })).toBe(
      'Chauffeur « Jean Mbarga » créé. Attention : son permis expire dans 16 jours.'
    );
    expect(driverCreatedMessage({ ...driver, permit_status: 'expiring', permit_days_left: 1 })).toContain('dans 1 jour.');
    expect(driverCreatedMessage({ ...driver, permit_status: 'expiring', permit_days_left: 0 })).toContain("aujourd'hui");
  });
});
