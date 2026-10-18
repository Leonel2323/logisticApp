import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VEHICLE_STATUS,
  LEGACY_TRAILER_TYPE,
  MISSION_STATUS_COLORS,
  MISSION_STATUS_LABELS,
  PORTEUR_CONTAINER_TYPES,
  VEHICLE_STATUS_COLORS,
  VEHICLE_STATUS_LABELS,
  VEHICLE_STATUS_OPTIONS,
  VEHICLE_STATUS_VALUES,
  VEHICLE_TYPE_LABELS,
  VEHICLE_TYPE_OPTIONS,
  VEHICLE_TYPE_VALUES,
  VEHICLE_YEAR_MIN,
  formatMileage,
  maxVehicleYear,
  missionRefusal,
  vehicleLabel,
  vehicleTypeText,
} from '../vehicleTypes';

// Les valeurs doivent rester celles du serveur (backend/src/constants/vehicles.js).
const BACKEND = readFileSync(resolve(__dirname, '../../../../backend/src/constants/vehicles.js'), 'utf8');
const backendList = (name) =>
  BACKEND.match(new RegExp(`${name} = Object\\.freeze\\(\\[([^\\]]+)\\]`))[1]
    .match(/'([^']+)'/g)
    .map((value) => value.slice(1, -1));

describe('vehicle constants', () => {
  it('match the server values, in the same order', () => {
    expect(VEHICLE_TYPE_VALUES).toEqual(backendList('VEHICLE_TYPES'));
    expect(VEHICLE_STATUS_VALUES).toEqual(backendList('VEHICLE_STATUSES'));
    expect(PORTEUR_CONTAINER_TYPES).toEqual(backendList('PORTEUR_CONTAINER_TYPES'));
    expect(BACKEND).toContain(`LEGACY_TRAILER_TYPE = '${LEGACY_TRAILER_TYPE}'`);
    expect(BACKEND).toContain(`DEFAULT_VEHICLE_STATUS = '${DEFAULT_VEHICLE_STATUS}'`);
    expect(BACKEND).toContain(`VEHICLE_YEAR_MIN = ${VEHICLE_YEAR_MIN};`);
  });

  it('label types and statuses in French', () => {
    expect(VEHICLE_TYPE_OPTIONS).toEqual([
      { value: 'TRACTEUR_SEMI', label: 'Tracteur + semi-remorque' },
      { value: 'PORTEUR', label: 'Camion porteur' },
    ]);
    // L'ancien type se lit encore (véhicules existants), sans pouvoir être choisi.
    expect(VEHICLE_TYPE_LABELS.REMORQUE).toBe('Remorque (ancien type)');
    expect(VEHICLE_STATUS_OPTIONS.map((option) => option.label)).toEqual(['Disponible', 'En mission', 'En maintenance']);
    expect(VEHICLE_STATUS_LABELS.en_mission).toBe('En mission');
  });

  it('give every status a colour', () => {
    expect(Object.keys(VEHICLE_STATUS_COLORS)).toEqual(VEHICLE_STATUS_VALUES);
    expect(Object.keys(MISSION_STATUS_COLORS)).toEqual(Object.keys(MISSION_STATUS_LABELS));
    expect(MISSION_STATUS_LABELS).toEqual({ en_cours: 'En cours', terminee: 'Terminée', annulee: 'Annulée' });
  });

  it('accept next year models at most, at Douala time', () => {
    expect(maxVehicleYear(new Date('2026-10-14T12:00:00Z'))).toBe(2027);
    expect(maxVehicleYear(new Date('2026-12-31T23:30:00Z'))).toBe(2028);
  });
});

describe('formatMileage', () => {
  it('groups thousands with a narrow no-break space and keeps the unit on the same line', () => {
    expect(formatMileage(250000)).toBe('250\u202f000\u00a0km');
    expect(formatMileage(0)).toBe('0\u00a0km');
  });

  it('returns null when the mileage is unknown', () => {
    expect(formatMileage(null)).toBeNull();
    expect(formatMileage(undefined)).toBeNull();
  });
});

describe('vehicleLabel', () => {
  it('joins brand and model, or returns null', () => {
    expect(vehicleLabel({ brand: 'Mercedes', model: 'Actros' })).toBe('Mercedes Actros');
    expect(vehicleLabel({ brand: 'Volvo', model: null })).toBe('Volvo');
    expect(vehicleLabel({ brand: null, model: '' })).toBeNull();
  });
});

describe('vehicleTypeText', () => {
  it('reads well inside parentheses', () => {
    expect(vehicleTypeText('PORTEUR')).toBe('Camion porteur');
    expect(vehicleTypeText('REMORQUE')).toBe('Remorque, ancien type');
  });
});

describe('missionRefusal', () => {
  const tractor = { type: 'TRACTEUR_SEMI', status: 'disponible' };

  it('accepts an available tractor for any container, and a porteur for 20 feet at most', () => {
    expect(missionRefusal(tractor, '40HC')).toBeNull();
    expect(missionRefusal({ type: 'PORTEUR', status: 'disponible' }, '20FT')).toBeNull();
    expect(missionRefusal({ type: 'PORTEUR', status: 'disponible' }, '10FT')).toBeNull();
  });

  it('explains every refusal of the server, the vehicle kind first', () => {
    expect(missionRefusal({ type: 'PORTEUR', status: 'disponible' }, '40FT')).toBe(
      'Camion porteur : conteneurs de 20 pieds au plus (celui-ci est un 40FT)'
    );
    expect(missionRefusal({ type: 'REMORQUE', status: 'disponible' }, '20FT')).toBe(
      'Remorque seule (ancien type) : choisissez le tracteur qui la tire'
    );
    expect(missionRefusal({ ...tractor, status: 'maintenance' }, '20FT')).toBe('En maintenance');
    expect(missionRefusal({ ...tractor, status: 'en_mission' }, '20FT')).toBe('Déjà en mission');
  });
});
