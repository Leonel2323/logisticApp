const { create, update, list } = require('../bookingValidation');

const BASE = { booking_number: 'BK0001', shipping_company: 'MAERSK', client_id: 1, start_date: '2026-10-10' };
const CALCULATED = 'Le statut est calculé automatiquement à partir des conteneurs et des dates.';

describe('bookingValidation — statut calculé', () => {
  it('accepts a booking without status', () => {
    expect(create.validate(BASE).error).toBeUndefined();
  });

  it('refuses a status sent on creation', () => {
    expect(create.validate({ ...BASE, status: 'cloture' }).error.details[0].message).toBe(CALCULATED);
  });

  it('refuses a status sent on update', () => {
    expect(update.validate({ status: 'retard' }).error.details[0].message).toBe(CALCULATED);
  });

  it('still allows filtering the list by status', () => {
    expect(list.validate({ status: 'retard' }).error).toBeUndefined();
    expect(list.validate({ status: 'inconnu' }).error).toBeDefined();
  });
});
