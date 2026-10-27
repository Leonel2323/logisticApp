const { create, update } = require('../clientValidation');

const BASE = { code: 'CLI0051', name: 'CLIENT ALPHA' };

describe('clientValidation — téléphones (2 maximum)', () => {
  it('accepts a second phone number', () => {
    const { error } = create.validate({ ...BASE, phone: '699000115', phone_2: '699000116' });

    expect(error).toBeUndefined();
  });

  it('rejects a second phone identical to the first', () => {
    const { error } = create.validate({ ...BASE, phone: '699000115', phone_2: '699000115' });

    expect(error.details[0].message).toBe('Le second numéro doit être différent du premier.');
  });

  it('rejects a second phone longer than 30 characters (raw input)', () => {
    const { error } = create.validate({ ...BASE, phone: '699000115', phone_2: '6'.repeat(31) });

    expect(error.details[0].message).toBe('Le second numéro ne doit pas dépasser 30 caractères.');
  });

  it('allows updating only the second phone', () => {
    const { error } = update.validate({ phone_2: '699000116' });

    expect(error).toBeUndefined();
  });
});

describe('clientValidation — identité légale (NIU, RCCM, CNI)', () => {
  it('normalises the NIU: spaces removed, uppercase, 14 characters', () => {
    const { error, value } = create.validate({ ...BASE, niu: ' m0123 4567 8901a ' });

    expect(error).toBeUndefined();
    expect(value.niu).toBe('M012345678901A');
  });

  it('rejects a NIU that is not 14 letters and digits', () => {
    const { error } = create.validate({ ...BASE, niu: 'M0123' });

    expect(error.details[0].message).toBe('Le NIU doit contenir 14 caractères (lettres et chiffres).');
  });

  it('accepts the RCCM and the CNI number in uppercase, and lets them be cleared', () => {
    const { value } = create.validate({ ...BASE, rccm: ' rc/dla/2015/b/1234 ', cni_number: ' 1234abc ' });

    expect(value).toMatchObject({ rccm: 'RC/DLA/2015/B/1234', cni_number: '1234ABC' });
    expect(update.validate({ niu: '', rccm: null, cni_number: '' }).error).toBeUndefined();
  });
});
