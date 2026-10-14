import { describe, expect, it } from 'vitest';
import { generateTemporaryPassword } from '../passwordGenerator';
import { evaluatePassword } from '../passwordStrength';

describe('generateTemporaryPassword', () => {
  it('produces 16 characters by default, valid for the server and rated « Excellent »', () => {
    const password = generateTemporaryPassword();

    expect(password).toHaveLength(16);
    expect(evaluatePassword(password)).toMatchObject({ valid: true, score: 4 });
  });

  it('always mixes lower case, upper case, digits and symbols', () => {
    for (let i = 0; i < 200; i += 1) {
      const password = generateTemporaryPassword();
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/\d/);
      expect(password).toMatch(/[^A-Za-z0-9]/);
    }
  });

  it('avoids characters that are easy to misread when dictated or copied by hand', () => {
    const sample = Array.from({ length: 300 }, () => generateTemporaryPassword()).join('');

    expect(sample).not.toMatch(/[0O1lI|`'"\s]/);
  });

  it('never repeats itself (cryptographic randomness)', () => {
    const passwords = new Set(Array.from({ length: 200 }, () => generateTemporaryPassword()));

    expect(passwords.size).toBe(200);
  });

  it('respects the requested length, never below 12', () => {
    expect(generateTemporaryPassword(20)).toHaveLength(20);
    expect(generateTemporaryPassword(6)).toHaveLength(12);
  });
});
