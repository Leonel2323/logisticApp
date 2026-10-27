import { describe, expect, it } from 'vitest';
import { clientErrorField } from '../clientApiErrors';

describe('clientErrorField — identité légale', () => {
  it('places NIU, RCCM and CNI refusals under their field', () => {
    expect(clientErrorField('Le NIU doit contenir 14 caractères (lettres et chiffres).')).toBe('niu');
    expect(clientErrorField('Le NIU M012345678901A est déjà attribué au client « SOCAMAR ».')).toBe('niu');
    expect(clientErrorField('Le RCCM ne doit pas dépasser 40 caractères.')).toBe('rccm');
    expect(clientErrorField('Le numéro de CNI ne doit pas dépasser 20 caractères.')).toBe('cni_number');
  });
});
