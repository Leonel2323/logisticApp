import { describe, expect, it } from 'vitest';
import { draftLabel, mergeDraft, toDraftData } from '../drafts';

describe('draftLabel', () => {
  it('names each draft from what was typed', () => {
    expect(draftLabel('bookings', { booking_number: 'zu1400003', shipping_company: 'MAERSK' })).toBe('ZU1400003 · MAERSK');
    expect(draftLabel('bookings', { booking_number: '', shipping_company: ' MSC ' })).toBe('MSC');
    expect(draftLabel('containers', { container_number: 'mscu1234567' })).toBe('MSCU1234567');
    expect(draftLabel('drivers', { first_name: 'Awa', last_name: 'Ngo' })).toBe('Awa Ngo');
    expect(draftLabel('fuel', { transaction_date: '2026-10-16' })).toBe('Plein du 16/10/2026');
  });

  it('is empty when nothing identifies the entry yet (the server names it)', () => {
    expect(draftLabel('clients', { name: '   ' })).toBe('');
  });

  it('never exceeds 120 characters', () => {
    expect(draftLabel('clients', { name: 'x'.repeat(300) })).toHaveLength(120);
  });
});

describe('toDraftData', () => {
  it('keeps the plain fields as typed, empty ones included', () => {
    expect(toDraftData({ booking_number: 'ZU1', client_id: 5, end_date: '', active: true })).toEqual({
      booking_number: 'ZU1',
      client_id: 5,
      end_date: '',
      active: true,
    });
  });

  it('drops what the server would refuse (objects, odd keys, undefined)', () => {
    expect(toDraftData({ nested: { a: 1 }, 'Bad-Key': 'x', missing: undefined, ok: 'y' })).toEqual({ ok: 'y' });
  });
});

describe('mergeDraft', () => {
  const DEFAULTS = { booking_number: '', client_id: '', planned_quantity: '' };

  it('restores the saved entry over the blank form', () => {
    expect(mergeDraft(DEFAULTS, { booking_number: 'ZU1', client_id: 5, planned_quantity: '12' })).toEqual({
      booking_number: 'ZU1',
      client_id: '5',
      planned_quantity: '12',
    });
  });

  it('ignores fields the form no longer has and keeps an empty value empty', () => {
    expect(mergeDraft(DEFAULTS, { removed_field: 'x', client_id: null })).toEqual(DEFAULTS);
  });
});
