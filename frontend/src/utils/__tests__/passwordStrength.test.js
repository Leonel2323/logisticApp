import { describe, expect, it } from 'vitest';
import { evaluatePassword, MAX_PASSWORD_BYTES, MIN_PASSWORD_LENGTH } from '../passwordStrength';

const ok = (result, id) => result.checks.find((check) => check.id === id).ok;

describe('evaluatePassword', () => {
  it('mirrors the server rules: 12 characters minimum, 72 bytes maximum', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(12);
    expect(MAX_PASSWORD_BYTES).toBe(72);
    expect(evaluatePassword('court').valid).toBe(false);
    expect(evaluatePassword('douze-carac!').valid).toBe(true);
  });

  it('counts bytes, not characters: 40 accented letters (80 bytes) are too long', () => {
    const result = evaluatePassword('é'.repeat(40));
    expect(result.valid).toBe(false);
    expect(result.tooLong).toBe(true);
    expect(ok(result, 'length')).toBe(true);
    expect(evaluatePassword('é'.repeat(30))).toMatchObject({ valid: true, tooLong: false });
  });

  it('describes each criterion in words (never colour alone)', () => {
    const result = evaluatePassword('abc');
    expect(result.checks.map((check) => check.label)).toEqual([
      '12 caractères minimum',
      'Minuscules et majuscules',
      'Au moins un chiffre',
      'Au moins un symbole',
    ]);
    expect(result.checks.every((check) => typeof check.ok === 'boolean')).toBe(true);
  });

  it.each([
    ['', 0, 'Vide'],
    ['abcdefghijkl', 1, 'Faible'],
    ['abcdefghijK1', 2, 'Moyen'],
    ['abcdefghijK1!', 3, 'Bon'],
    ['Port-de-Douala-2026!', 4, 'Excellent'],
  ])('%j → score %i (%s)', (password, score, label) => {
    expect(evaluatePassword(password)).toMatchObject({ score, label });
  });

  it('caps a short password at « Faible » whatever its variety', () => {
    expect(evaluatePassword('Ab1!')).toMatchObject({ score: 1, label: 'Faible', valid: false });
  });
});
