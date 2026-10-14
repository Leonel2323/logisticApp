import { describe, expect, it } from 'vitest';
import { doualaLocalToISO, formatDate, formatDateTime, isoToDoualaLocal } from '../date';

describe('doualaLocalToISO', () => {
  it('reads a datetime-local value as Douala time, whatever the browser time zone', () => {
    expect(doualaLocalToISO('2026-10-14T08:30')).toBe('2026-10-14T08:30:00+01:00');
    expect(doualaLocalToISO('2026-10-14T08:30:45')).toBe('2026-10-14T08:30:45+01:00');
  });

  it('returns null for an empty or malformed value', () => {
    expect(doualaLocalToISO('')).toBeNull();
    expect(doualaLocalToISO(null)).toBeNull();
    expect(doualaLocalToISO('14/10/2026 08:30')).toBeNull();
  });
});

describe('isoToDoualaLocal', () => {
  it('turns an API timestamp into a datetime-local value in Douala time', () => {
    expect(isoToDoualaLocal('2026-10-14T07:30:00.000Z')).toBe('2026-10-14T08:30');
    // Minuit à Douala = 23 h UTC la veille.
    expect(isoToDoualaLocal('2026-10-13T23:15:00.000Z')).toBe('2026-10-14T00:15');
  });

  it('round-trips with doualaLocalToISO', () => {
    expect(isoToDoualaLocal(doualaLocalToISO('2026-01-01T00:00'))).toBe('2026-01-01T00:00');
  });

  it('returns an empty string without a valid date', () => {
    expect(isoToDoualaLocal(null)).toBe('');
    expect(isoToDoualaLocal('pas une date')).toBe('');
  });
});

describe('formatDateTime', () => {
  it('shows a timestamp as DD/MM/YYYY HH:mm in Douala time', () => {
    expect(formatDateTime('2026-10-14T07:30:00.000Z')).toBe('14/10/2026 08:30');
    expect(formatDateTime('2026-10-13T23:15:00.000Z')).toBe('14/10/2026 00:15');
  });

  it('shows a dash without a valid date', () => {
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime('pas une date')).toBe('—');
  });
});

describe('formatDate', () => {
  it('formats an API date ("YYYY-MM-DD") as DD/MM/YYYY without going through the time zone', () => {
    expect(formatDate('2026-10-06')).toBe('06/10/2026');
    expect(formatDate('2026-01-01')).toBe('01/01/2026');
  });

  it('only keeps the day part of a full timestamp', () => {
    expect(formatDate('2026-10-06T00:00:00.000Z')).toBe('06/10/2026');
  });

  it('shows a dash when there is no date', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate(undefined)).toBe('—');
    expect(formatDate('')).toBe('—');
  });
});
