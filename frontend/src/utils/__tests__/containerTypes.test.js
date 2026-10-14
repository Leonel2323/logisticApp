import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONTAINER_CATEGORY_COLORS,
  CONTAINER_CATEGORY_LABELS,
  CONTAINER_CATEGORY_OPTIONS,
  CONTAINER_CATEGORY_VALUES,
  CONTAINER_STATE_LABELS,
  CONTAINER_STATE_OPTIONS,
  CONTAINER_TYPE_OPTIONS,
  CONTAINER_TYPE_VALUES,
  DEFAULT_CONTAINER_CATEGORY,
  PROCESSING_STATUS_COLORS,
  PROCESSING_STATUS_LABELS,
  PROCESSING_STATUS_OPTIONS,
} from '../containerTypes';

// Les valeurs doivent rester celles du serveur (backend/src/constants/containers.js).
const BACKEND = readFileSync(resolve(__dirname, '../../../../backend/src/constants/containers.js'), 'utf8');
const backendList = (name) =>
  BACKEND.match(new RegExp(`${name} = Object\\.freeze\\(\\[([^\\]]+)\\]`))[1]
    .match(/'([^']+)'/g)
    .map((value) => value.slice(1, -1));

describe('container constants', () => {
  it('match the server values, in the same order', () => {
    expect(CONTAINER_TYPE_VALUES).toEqual(backendList('CONTAINER_TYPES'));
    expect(CONTAINER_STATE_OPTIONS.map((o) => o.value)).toEqual(backendList('CONTAINER_STATES'));
    expect(CONTAINER_CATEGORY_VALUES).toEqual(backendList('CONTAINER_CATEGORIES'));
  });

  it('offer the 40HC type', () => {
    expect(CONTAINER_TYPE_OPTIONS[0]).toEqual({ value: '40HC', label: '40HC' });
  });

  it('label states and categories in French', () => {
    expect(CONTAINER_STATE_LABELS).toEqual({ PLEIN: 'Plein', VIDE: 'Vide' });
    expect(CONTAINER_CATEGORY_LABELS).toEqual({
      standard: 'Standard',
      reefer: 'Frigorifique (reefer)',
      open_top: 'Open top',
      flat_rack: 'Flat rack',
      conteneur_citerne: 'Citerne',
    });
    expect(CONTAINER_CATEGORY_OPTIONS).toHaveLength(5);
  });

  it('default to the standard category, like the database', () => {
    expect(DEFAULT_CONTAINER_CATEGORY).toBe('standard');
  });

  it('give every category and processing status a badge colour (the label is always shown too)', () => {
    CONTAINER_CATEGORY_VALUES.forEach((value) => expect(CONTAINER_CATEGORY_COLORS[value]).toMatch(/^bg-\S+ text-\S+ ring-\S+$/));
    expect(Object.keys(PROCESSING_STATUS_COLORS)).toEqual(['en_attente', 'traite']);
    expect(PROCESSING_STATUS_LABELS).toEqual({ en_attente: 'En attente', traite: 'Traité' });
  });

  it('describe the processing status filter', () => {
    expect(PROCESSING_STATUS_OPTIONS).toEqual([
      { value: 'en_attente', label: 'En attente' },
      { value: 'traite', label: 'Traité' },
    ]);
  });
});
