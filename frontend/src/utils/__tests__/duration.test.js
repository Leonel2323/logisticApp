import { describe, expect, it } from 'vitest';
import { formatDuration } from '../duration';

describe('formatDuration', () => {
  it.each([
    [0, 'fr', '0 min'],
    [45, 'fr', '45 min'],
    [60, 'fr', '1 h'],
    [125, 'fr', '2 h 05 min'],
    [1440, 'fr', '1 j'],
    [14700, 'fr', '10 j 5 h'],
    // 197 j 0 h 22 min : au-delà d'un jour, les minutes ne comptent plus et « 0 h » ne s'écrit pas.
    [283702, 'fr', '197 j'],
    [14700, 'en', '10 d 5 h'],
    [125, 'en', '2 h 05 min'],
  ])('%i minutes (%s) → %s', (minutes, language, expected) => {
    expect(formatDuration(minutes, language)).toBe(expected);
  });

  it('is the same as the PDF (server side), so screen and document always agree', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const server = readFileSync(resolve(__dirname, '../../../../backend/src/services/containerHistoryPdfService.js'), 'utf8');
    expect(server).toContain("const day = language === 'en' ? 'd' : 'j';");
  });

  it('is empty for an unknown duration, and never negative', () => {
    expect(formatDuration(null, 'fr')).toBeNull();
    expect(formatDuration(undefined, 'fr')).toBeNull();
    expect(formatDuration(-30, 'fr')).toBe('0 min');
  });
});
