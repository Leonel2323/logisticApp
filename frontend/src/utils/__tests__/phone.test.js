import { describe, expect, it } from 'vitest';
import { formatPhone, phoneHref } from '../phone';

describe('formatPhone', () => {
  it.each([
    ['+237699001122', '+237 6 99 00 11 22'],
    ['+237222421234', '+237 2 22 42 12 34'],
  ])('groups a Cameroonian number: %s → %s', (input, expected) => {
    expect(formatPhone(input)).toBe(expected);
  });

  it('keeps a foreign number as stored (E.164)', () => {
    expect(formatPhone('+33612345678')).toBe('+33612345678');
  });

  it.each([[null], [undefined], ['']])('returns a dash for %p', (input) => {
    expect(formatPhone(input)).toBe('—');
  });
});

describe('phoneHref', () => {
  it('builds a tel: link from the E.164 number', () => {
    expect(phoneHref('+237699001122')).toBe('tel:+237699001122');
  });

  it('returns null without a number', () => {
    expect(phoneHref(null)).toBeNull();
  });
});
