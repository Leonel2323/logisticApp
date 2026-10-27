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
  AUTO_STATUS_REASON,
  DRIVER_STATUS_REASON_OPTIONS,
  DRIVER_STATUS_REASON_VALUES,
  DRIVER_STATUS_REASON_LABELS,
  REASON_FILTER_OPTIONS,
  REASONS_REQUIRING_NOTE,
  STATUS_NOTE_MIN,
  STATUS_NOTE_MAX,
  RETURN_MAX_DAYS,
  statusReasonLabel,
} from '../driverTypes';

// Les valeurs doivent rester celles du serveur (backend/src/constants/drivers.js).
const BACKEND = readFileSync(resolve(__dirname, '../../../../backend/src/constants/drivers.js'), 'utf8');
const backendList = (name) =>
  BACKEND.match(new RegExp(`${name} = Object\\.freeze\\(\\[([^\\]]+)\\]`))[1]
    .match(/'([^']+)'/g)
    .map((value) => value.slice(1, -1));

describe('reasons of a driver out of service', () => {
  it('match the server values, in the same order, and never offer the automatic one', () => {
    expect(DRIVER_STATUS_REASON_VALUES).toEqual(backendList('DRIVER_STATUS_REASONS'));
    expect(REASONS_REQUIRING_NOTE).toEqual(backendList('REASONS_REQUIRING_NOTE'));
    expect(BACKEND).toContain(`AUTO_STATUS_REASON = '${AUTO_STATUS_REASON}'`);
    expect(BACKEND).toContain(`STATUS_NOTE_MIN = ${STATUS_NOTE_MIN};`);
    expect(BACKEND).toContain(`STATUS_NOTE_MAX = ${STATUS_NOTE_MAX};`);
    expect(BACKEND).toContain(`RETURN_MAX_DAYS = ${RETURN_MAX_DAYS};`);
    expect(DRIVER_STATUS_REASON_VALUES).not.toContain(AUTO_STATUS_REASON);
  });

  it('label and describe each reason, in French', () => {
    expect(DRIVER_STATUS_REASON_OPTIONS.map((option) => option.label)).toEqual([
      'Congé',
      'Suspension',
      'Mise à pied',
      'Indisponibilité temporaire',
      'Accident',
      'Autre motif',
    ]);
    DRIVER_STATUS_REASON_OPTIONS.forEach((option) => expect(option.description).toMatch(/\.$/));
    expect(DRIVER_STATUS_REASON_LABELS.permis_expire).toBe('Permis expiré');
  });

  it('filters the list by any reason, the automatic one included', () => {
    expect(REASON_FILTER_OPTIONS.map((option) => option.value)).toEqual([...DRIVER_STATUS_REASON_VALUES, 'permis_expire']);
  });

  it('names the reason of a driver, nothing for a driver in service', () => {
    expect(statusReasonLabel({ status: 'inactif', status_reason: 'mise_a_pied' })).toBe('Mise à pied');
    expect(statusReasonLabel({ status: 'inactif', status_reason: 'permis_expire' })).toBe('Permis expiré');
    expect(statusReasonLabel({ status: 'inactif', status_reason: null })).toBeNull();
    expect(statusReasonLabel({ status: 'actif', status_reason: null })).toBeNull();
  });
});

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
