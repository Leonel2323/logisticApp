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
  MOVEMENT_TYPE_LABELS,
  PROCESSING_STATUS_COLORS,
  PROCESSING_STATUS_LABELS,
  PROCESSING_STATUS_OPTIONS,
  arrivalOf,
  historyBeyondArrival,
  processingStatus,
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
    // Cycle de vie : mêmes statuts, dans le même ordre, que la contrainte containers_status_check.
    expect(PROCESSING_STATUS_OPTIONS.map((o) => o.value)).toEqual(backendList('CONTAINER_STATUSES'));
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
    expect(Object.keys(PROCESSING_STATUS_COLORS)).toEqual(['en_attente', 'en_cours', 'traite']);
    expect(PROCESSING_STATUS_LABELS).toEqual({ en_attente: 'En attente', en_cours: 'En cours', traite: 'Traité' });
  });

  it('describe the processing status filter', () => {
    expect(PROCESSING_STATUS_OPTIONS).toEqual([
      { value: 'en_attente', label: 'En attente' },
      { value: 'en_cours', label: 'En cours' },
      { value: 'traite', label: 'Traité' },
    ]);
  });

  it('read the status sent by the server, else deduce it from the processing flag', () => {
    expect(processingStatus({ status: 'en_cours', is_processed: false })).toBe('en_cours');
    expect(processingStatus({ status: 'traite', is_processed: true })).toBe('traite');
    expect(processingStatus({ is_processed: true })).toBe('traite');
    expect(processingStatus({ is_processed: false })).toBe('en_attente');
    expect(processingStatus({})).toBe('en_attente');
  });

  it('count only the history beyond the arrival: an exit, a return, even a cancelled one', () => {
    const arrival = { seq: 1, movement_type: 'IN' };
    expect(historyBeyondArrival([])).toEqual([]);
    expect(historyBeyondArrival(undefined)).toEqual([]);
    expect(historyBeyondArrival([arrival])).toEqual([]);
    expect(historyBeyondArrival([arrival, { seq: 2, movement_type: 'OUT', cancelled_at: '2026-10-16' }])).toHaveLength(1);
    // Sans rang (donnée ancienne) : compté, le serveur reste juge.
    expect(historyBeyondArrival([{ movement_type: 'IN' }])).toHaveLength(1);
  });

  it('read the arrival from the container, else from its first active IN movement', () => {
    const movements = [
      { seq: 1, movement_type: 'IN', movement_datetime: '2026-10-08T18:40:00.000Z', cancelled_at: null },
      { seq: 2, movement_type: 'OUT', movement_datetime: '2026-10-09T08:00:00.000Z', cancelled_at: null },
    ];
    expect(arrivalOf({ arrival_datetime: '2026-10-01T00:00:00.000Z' }, movements)).toBe('2026-10-01T00:00:00.000Z');
    expect(arrivalOf({ arrival_datetime: null }, movements)).toBe('2026-10-08T18:40:00.000Z');
    expect(arrivalOf({ arrival_datetime: null, movements })).toBe('2026-10-08T18:40:00.000Z');
    expect(arrivalOf({ arrival_datetime: null }, [movements[1]])).toBeNull();
    expect(arrivalOf({ arrival_datetime: null }, [{ ...movements[0], cancelled_at: '2026-10-09' }])).toBeNull();
    expect(arrivalOf(null)).toBeNull();
  });

  it('give each movement a plain-words label', () => {
    expect(MOVEMENT_TYPE_LABELS).toEqual({ IN: 'Arrivée sur le parc', OUT: 'Sortie' });
  });
});
