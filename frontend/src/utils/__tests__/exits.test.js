import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DESTINATION_TYPES, EXIT_LIMITS, EXIT_REASONS, SHARE_DURATIONS, buildExitPayload, validateExitForm } from '../exits';
import { resources } from '../../i18n';

const VALID = {
  vehicleId: 7,
  driverId: '12',
  destinationType: 'client',
  destinationName: ' CAMRAIL ',
  destinationAddress: '  ',
  reason: 'livraison',
  reasonNote: 'ignoré',
  vesselName: 'ignoré',
  voyageNumber: 'ignoré',
  sealNumber: ' P123 ',
  notes: ' RAS ',
  processed: false,
  assignDriver: false,
};

describe('same values as the server', () => {
  const server = readFileSync(resolve(__dirname, '../../../../backend/src/constants/exits.js'), 'utf8');
  const list = (name) => server.match(new RegExp(`${name} = Object\\.freeze\\(\\[([^\\]]+)\\]`))[1].match(/'([^']+)'/g).map((v) => v.slice(1, -1));

  it('destination types and reasons', () => {
    expect(DESTINATION_TYPES).toEqual(list('DESTINATION_TYPES'));
    expect(EXIT_REASONS).toEqual(list('EXIT_REASONS'));
  });

  it('lengths of the fields', () => {
    const limit = (name) => Number(server.match(new RegExp(`${name}: (\\d+)`))[1]);
    expect(EXIT_LIMITS).toEqual({
      destinationName: limit('DESTINATION_NAME'),
      destinationAddress: limit('DESTINATION_ADDRESS'),
      reasonNote: limit('REASON_NOTE'),
      vesselName: limit('VESSEL_NAME'),
      voyageNumber: limit('VOYAGE_NUMBER'),
      sealNumber: limit('SEAL_NUMBER'),
      notes: limit('NOTES'),
    });
  });

  it('proposes durations the server accepts (1 hour to 30 days)', () => {
    SHARE_DURATIONS.forEach(({ hours }) => {
      expect(hours).toBeGreaterThanOrEqual(1);
      expect(hours).toBeLessThanOrEqual(720);
    });
  });
});

describe('labels', () => {
  it.each(['fr', 'en'])('every destination type, reason and duration has its %s label', (language) => {
    const t = resources[language].exits;
    DESTINATION_TYPES.forEach((value) => expect(t.destinationTypes[value]).toBeTruthy());
    DESTINATION_TYPES.forEach((value) => expect(t.destinationHints[value]).toBeTruthy());
    EXIT_REASONS.forEach((value) => expect(t.reasons[value]).toBeTruthy());
    SHARE_DURATIONS.forEach(({ key }) => expect(t.share.durations[key]).toBeTruthy());
  });
});

describe('buildExitPayload', () => {
  it('trims the text and drops what is empty', () => {
    expect(buildExitPayload(VALID)).toEqual({
      vehicle_id: 7,
      driver_id: 12,
      destination_type: 'client',
      destination_name: 'CAMRAIL',
      reason: 'livraison',
      seal_number: 'P123',
      notes: 'RAS',
      processed: false,
    });
  });

  it('asks for the lasting assignment only when it is wanted, with a chosen driver', () => {
    expect(buildExitPayload({ ...VALID, assignDriver: true })).toMatchObject({ driver_id: 12, assign_driver: true });
    expect(buildExitPayload({ ...VALID, assignDriver: true, driverId: '' })).not.toHaveProperty('assign_driver');
    expect(buildExitPayload(VALID)).not.toHaveProperty('assign_driver');
  });

  it('keeps the vessel and the voyage for an export only, the precision for « autre » only', () => {
    const exportPayload = buildExitPayload({ ...VALID, reason: 'export', vesselName: ' MSC Anna ', voyageNumber: '045E' });
    expect(exportPayload).toMatchObject({ vessel_name: 'MSC Anna', voyage_number: '045E' });
    expect(exportPayload).not.toHaveProperty('reason_note');

    const other = buildExitPayload({ ...VALID, reason: 'autre', reasonNote: ' Inspection ' });
    expect(other).toMatchObject({ reason_note: 'Inspection' });
    expect(other).not.toHaveProperty('vessel_name');
  });

  it('leaves the driver to the server when none is chosen, and keeps « processed » explicit', () => {
    const payload = buildExitPayload({ ...VALID, driverId: '', processed: true });
    expect(payload).not.toHaveProperty('driver_id');
    expect(payload.processed).toBe(true);
  });
});

describe('validateExitForm', () => {
  it('accepts a complete form', () => {
    expect(validateExitForm(VALID)).toEqual({});
  });

  it('lists every missing field', () => {
    expect(validateExitForm({ processed: null })).toEqual({
      vehicle: 'vehicle',
      driver: 'driver',
      destinationType: 'destinationType',
      destinationName: 'destinationName',
      reason: 'reason',
      notes: 'notes',
      processed: 'processed',
    });
  });

  it('refuses a blank destination name, an export without vessel and an « autre » without precision', () => {
    expect(validateExitForm({ ...VALID, destinationName: '   ' })).toEqual({ destinationName: 'destinationName' });
    expect(validateExitForm({ ...VALID, reason: 'export', vesselName: ' ' })).toEqual({ vesselName: 'vesselName' });
    expect(validateExitForm({ ...VALID, reason: 'autre', reasonNote: '' })).toEqual({ reasonNote: 'reasonNote' });
  });

  it('accepts « processed » as true or false, never undefined or a string', () => {
    expect(validateExitForm({ ...VALID, processed: true })).toEqual({});
    expect(validateExitForm({ ...VALID, processed: undefined })).toEqual({ processed: 'processed' });
    expect(validateExitForm({ ...VALID, processed: 'false' })).toEqual({ processed: 'processed' });
  });

  it('only uses error keys that exist in both languages', () => {
    const keys = [
      ...Object.values(validateExitForm({ processed: null, reason: 'export', vesselName: '' }, { sealRequired: true })),
      ...Object.values(validateExitForm({ ...VALID, notes: 'ok' })),
    ];
    ['fr', 'en'].forEach((language) => keys.forEach((key) => expect(resources[language].exits.dialog.errors[key]).toBeTruthy()));
  });
  it('requires the seal of a full container only', () => {
    expect(validateExitForm({ ...VALID, sealNumber: '  ' }, { sealRequired: true })).toEqual({ sealNumber: 'sealNumber' });
    expect(validateExitForm({ ...VALID, sealNumber: '' })).toEqual({});
    expect(validateExitForm(VALID, { sealRequired: true })).toEqual({});
  });

  it('requires observations of three characters at least, like the server (« RAS »)', () => {
    expect(validateExitForm({ ...VALID, notes: '   ' })).toEqual({ notes: 'notes' });
    expect(validateExitForm({ ...VALID, notes: ' ok ' })).toEqual({ notes: 'notesShort' });
    expect(validateExitForm({ ...VALID, notes: 'RAS' })).toEqual({});
  });
});
