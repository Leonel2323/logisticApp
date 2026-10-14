import { describe, expect, it } from 'vitest';
import { readText } from '../listParams';

describe('readText', () => {
  it('trims the value and returns null when nothing is left', () => {
    expect(readText('  MSCU  ')).toBe('MSCU');
    expect(readText('   ')).toBeNull();
    expect(readText(null)).toBeNull();
  });

  it('cuts a value longer than the API accepts (100 characters by default)', () => {
    expect(readText('A'.repeat(150))).toHaveLength(100);
    expect(readText('ABCDEF', 3)).toBe('ABC');
  });
});
