const { create, importCreate, update, list } = require('../bookingValidation');

const BASE = {
  booking_number: 'MSKU1234567',
  shipping_company: 'MAERSK',
  client_id: 1,
  start_date: '2026-10-10',
  end_date: '2026-11-10',
  planned_quantity: 12,
};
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

  it('still allows filtering the list by status, « en attente » included', () => {
    ['en_attente', 'en_cours', 'retard', 'cloture'].forEach((status) => expect(list.validate({ status }).error).toBeUndefined());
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

describe('bookingValidation — numéro saisi par l’utilisateur', () => {
  it('requires the booking number on creation, in French', () => {
    const { booking_number: _omitted, ...withoutNumber } = BASE;
    expect(create.validate(withoutNumber).error.details[0].message).toBe('Le numéro de booking est requis.');
    expect(create.validate({ ...BASE, booking_number: '  ' }).error.details[0].message).toBe('Le numéro de booking est requis.');
  });

  it('keeps the number as typed, trimmed and upper-cased', () => {
    expect(create.validate({ ...BASE, booking_number: ' zu1400003 ' }).value.booking_number).toBe('ZU1400003');
    expect(create.validate({ ...BASE, booking_number: 'BK-2026/14' }).error).toBeUndefined();
  });

  it('refuses characters that never appear in a booking number', () => {
    const { error } = create.validate({ ...BASE, booking_number: 'BK 0001' });
    expect(error.details[0].message).toBe('Le numéro de booking ne peut contenir que des lettres, des chiffres, « - » et « / ».');
  });

  it('the Excel import keeps its own numbers (required)', () => {
    const { booking_number: _omitted, ...withoutNumber } = BASE;
    expect(importCreate.validate({ ...BASE, booking_number: ' ZU1400003 ' }).value.booking_number).toBe('ZU1400003');
    expect(importCreate.validate(withoutNumber).error.details[0].message).toBe('Le numéro de booking est requis.');
  });
});

describe('bookingValidation — validation définitive', () => {
  it('requires the end date on creation', () => {
    const { end_date: _omitted, ...withoutEnd } = BASE;
    expect(create.validate(withoutEnd).error.details[0].message).toBe('La date de fin est requise.');
    expect(create.validate({ ...BASE, end_date: null }).error.details[0].message).toBe('La date de fin est requise.');
  });

  it('never removes the end date of an existing booking', () => {
    expect(update.validate({ end_date: null }).error.details[0].message).toBe('La date de fin est requise.');
  });

  it('requires the planned number of containers on creation', () => {
    const { planned_quantity: _omitted, ...withoutQuantity } = BASE;
    expect(create.validate(withoutQuantity).error.details[0].message).toBe('Le nombre de conteneurs prévus est requis.');
  });

  it('bounds the planned number of containers', () => {
    expect(create.validate({ ...BASE, planned_quantity: 0 }).error.details[0].message).toBe('Le nombre de conteneurs prévus doit être compris entre 1 et 9999.');
    expect(create.validate({ ...BASE, planned_quantity: 10000 }).error.details[0].message).toBe('Le nombre de conteneurs prévus doit être compris entre 1 et 9999.');
    expect(create.validate({ ...BASE, planned_quantity: 2.5 }).error.details[0].message).toBe('Le nombre de conteneurs prévus doit être un nombre entier.');
  });

  it('lets an authorised user change only the planned number', () => {
    expect(update.validate({ planned_quantity: 8 }).error).toBeUndefined();
  });

  it('the Excel import may omit the planned number (older files)', () => {
    const { planned_quantity: _omitted, ...withoutQuantity } = BASE;
    expect(importCreate.validate(withoutQuantity).error).toBeUndefined();
  });

  it('never accepts the author from the client (set by the server)', () => {
    expect(create.validate({ ...BASE, created_by: 3 }).error).toBeDefined();
    expect(update.validate({ created_by: 3 }).error).toBeDefined();
  });
});
