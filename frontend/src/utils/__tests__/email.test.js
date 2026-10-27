import { describe, expect, it } from 'vitest';
import { EMAIL_MAX, EMAIL_MESSAGES, isValidEmail, normalizeEmail, validateEmail } from '../email';

describe('isValidEmail', () => {
  it.each(['jean@sobro.cm', 'jean.paul+fret@sobro-logistics.com', 'a@b.co', 'prenom_nom@sub.domaine.cm', "o'neil@sobro.cm"])('accepts %s', (value) => {
    expect(isValidEmail(value)).toBe(true);
  });

  it.each([
    ['sans arobase', 'jean.sobro.cm'],
    ['sans domaine', 'jean@'],
    ['sans partie locale', '@sobro.cm'],
    ['domaine sans point', 'jean@sobro'],
    ['deux arobases', 'jean@@sobro.cm'],
    ['espace', 'jean paul@sobro.cm'],
    ['points consécutifs', 'jean..paul@sobro.cm'],
    ['point au début', '.jean@sobro.cm'],
    ['point à la fin', 'jean.@sobro.cm'],
    ['extension d’un caractère', 'jean@sobro.c'],
    ['extension numérique', 'jean@sobro.123'],
    ['tiret en début de domaine', 'jean@-sobro.cm'],
    ['virgule', 'jean,paul@sobro.cm'],
    ['partie locale de plus de 64 caractères', `${'a'.repeat(65)}@sobro.cm`],
  ])('refuses an address %s', (_label, value) => {
    expect(isValidEmail(value)).toBe(false);
  });

  it('refuses an address over 254 characters', () => {
    expect(isValidEmail(`${'a'.repeat(60)}@${'b'.repeat(60)}.${'c'.repeat(60)}.${'d'.repeat(60)}.${'e'.repeat(20)}.cm`)).toBe(false);
    expect(EMAIL_MAX).toBe(254);
  });
});

describe('normalizeEmail', () => {
  it('trims and lowercases, like the server, and tolerates a missing value', () => {
    expect(normalizeEmail('  Jean.Paul@SOBRO.cm ')).toBe('jean.paul@sobro.cm');
    expect(normalizeEmail(undefined)).toBe('');
    expect(normalizeEmail(null)).toBe('');
  });
});

describe('validateEmail (react-hook-form rule)', () => {
  it('is true for a valid address, whatever its spaces and case', () => {
    expect(validateEmail('  Jean@SOBRO.cm ')).toBe(true);
  });

  it('asks for the address when it is required and empty, and accepts empty when optional', () => {
    expect(validateEmail('   ', { required: true })).toBe(EMAIL_MESSAGES.required);
    expect(validateEmail('   ')).toBe(true);
    expect(validateEmail('')).toBe(true);
  });

  it('names the problem: invalid format, or too long', () => {
    expect(validateEmail('pas-un-email')).toBe(EMAIL_MESSAGES.invalid);
    expect(validateEmail(`${'a'.repeat(250)}@sobro.cm`)).toBe(EMAIL_MESSAGES.tooLong);
  });
});
