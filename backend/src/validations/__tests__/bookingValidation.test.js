const { create, importCreate, update, list } = require('../bookingValidation');

const BASE = { shipping_company: 'MAERSK', client_id: 1, start_date: '2026-10-10' };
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

describe('bookingValidation — modification partielle', () => {
  it('refuses an empty update in French', () => {
    expect(update.validate({}).error.details[0].message).toBe('Aucune modification fournie.');
  });

  it('accepts changing only the end date (compared to the stored start by the model)', () => {
    expect(update.validate({ end_date: '2026-11-30' }).error).toBeUndefined();
  });

  it('refuses an end date before the start date sent with it, in French', () => {
    const { error } = update.validate({ start_date: '2026-11-10', end_date: '2026-11-01' });
    expect(error.details[0].message).toBe('La date de fin doit être postérieure ou égale à la date de début.');
  });

  it('trims the text fields (no duplicate company because of a space)', () => {
    const { value } = importCreate.validate({ ...BASE, booking_number: '  BK0001 ', shipping_company: ' MSC ' });
    expect(value).toMatchObject({ booking_number: 'BK0001', shipping_company: 'MSC' });
  });

  it('refuses a blank company name', () => {
    expect(create.validate({ ...BASE, shipping_company: '   ' }).error.details[0].message).toBe('La compagnie maritime est requise.');
  });
});

describe('bookingValidation — identifiants dans les limites de la base', () => {
  it('refuses a client id beyond the PostgreSQL integer range (instead of a 500)', () => {
    expect(create.validate({ ...BASE, client_id: 3000000000 }).error.details[0].message).toBe("L'identifiant du client est trop grand.");
    expect(list.validate({ client_id: 3000000000 }).error).toBeDefined();
  });
});

describe('bookingValidation — numéro attribué par l’application', () => {
  const API_BOOKING = { shipping_company: 'MAERSK', client_id: 1, start_date: '2026-10-10' };

  it('creates a booking without number (it is generated)', () => {
    expect(create.validate(API_BOOKING).error).toBeUndefined();
  });

  it('refuses a number sent to the API, in French', () => {
    const { error } = create.validate({ ...API_BOOKING, booking_number: 'BK0001' });
    expect(error.details[0].message).toBe('Le numéro de booking est attribué automatiquement.');
  });

  it('the Excel import keeps its own numbers (required)', () => {
    expect(importCreate.validate({ ...API_BOOKING, booking_number: ' ZU1400003 ' }).value.booking_number).toBe('ZU1400003');
    expect(importCreate.validate(API_BOOKING).error.details[0].message).toBe('Le numéro de booking est requis.');
  });
});
