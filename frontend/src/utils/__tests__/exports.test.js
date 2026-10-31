import { describe, expect, it } from 'vitest';
import { daysLeft, exportFileName, exportFilters, formatSize } from '../exports';

describe('exportFileName', () => {
  it('uses the export name without characters forbidden in file names (same rule as the server)', () => {
    expect(exportFileName({ name: 'Bookings - 20/10/2026 09:00', format: 'pdf' })).toBe('Bookings - 20-10-2026 09-00.pdf');
    expect(exportFileName({ name: '   ', format: 'xlsx', module: 'drivers' })).toBe('drivers.xlsx');
  });
});

describe('daysLeft', () => {
  const NOW = new Date('2026-10-24T10:00:00.000Z');
  it('counts the whole days left, never below zero', () => {
    expect(daysLeft('2027-01-22T10:00:00.000Z', NOW)).toBe(90);
    expect(daysLeft('2026-10-24T22:00:00.000Z', NOW)).toBe(0);
    expect(daysLeft('2026-10-01T00:00:00.000Z', NOW)).toBe(0);
    expect(daysLeft('pas une date', NOW)).toBeNull();
  });
});

describe('formatSize', () => {
  it('writes kilo and mega bytes', () => {
    expect(formatSize(85_000)).toBe('83 Ko');
    expect(formatSize(200)).toBe('1 Ko');
    expect(formatSize(1_300_000)).toBe('1,2 Mo');
    expect(formatSize(1_300_000, { kilo: 'KB', mega: 'MB', locale: 'en-GB' })).toBe('1.2 MB');
  });
});

describe('exportFilters', () => {
  it('drops pagination and empty values', () => {
    expect(exportFilters({ status: 'retard', search: '', page: 3, limit: 50, client_id: '4', type: null })).toEqual({ status: 'retard', client_id: '4' });
  });
});
