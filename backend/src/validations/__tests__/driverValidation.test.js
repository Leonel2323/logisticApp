const { create, update } = require('../driverValidation');

const BASE = { first_name: 'Jean', last_name: 'Mbarga' };

describe('driverValidation — téléphone', () => {
  it('accepts a raw phone input (driverModel converts it to E.164)', () => {
    const { error, value } = create.validate({ ...BASE, phone: ' +237 699-00-11-22 ' });

    expect(error).toBeUndefined();
    expect(value.phone).toBe('+237 699-00-11-22');
  });

  it('rejects a phone longer than 30 characters (raw input)', () => {
    const { error } = create.validate({ ...BASE, phone: '6'.repeat(31) });

    expect(error.details[0].message).toBe('Le numéro de téléphone ne doit pas dépasser 30 caractères.');
  });

  it('allows an empty phone and updating the phone alone', () => {
    expect(create.validate({ ...BASE, phone: '' }).error).toBeUndefined();
    expect(update.validate({ phone: '699001122' }).error).toBeUndefined();
  });
});
