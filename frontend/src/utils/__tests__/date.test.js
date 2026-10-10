import { describe, expect, it } from 'vitest';
import { formatDate } from '../date';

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
