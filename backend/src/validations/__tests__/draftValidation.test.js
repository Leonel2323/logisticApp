const { create, update, list } = require('../draftValidation');

const DRAFT = { resource: 'bookings', label: 'ZU1400003 · MAERSK', data: { booking_number: 'ZU1400003', client_id: 5, end_date: '' } };

describe('draftValidation — création', () => {
  it('accepts an incomplete entry, kept as typed', () => {
    const { error, value } = create.validate(DRAFT);
    expect(error).toBeUndefined();
    expect(value.data).toEqual({ booking_number: 'ZU1400003', client_id: 5, end_date: '' });
  });

  it('names an untitled draft', () => {
    expect(create.validate({ ...DRAFT, label: '   ' }).value.label).toBe('Brouillon sans titre');
    expect(create.validate({ resource: 'clients', data: {} }).value.label).toBe('Brouillon sans titre');
  });

  it('refuses an unknown form, in French', () => {
    expect(create.validate({ ...DRAFT, resource: 'users' }).error.details[0].message).toBe('Formulaire inconnu.');
  });

  it('refuses nested objects and over-long values (no arbitrary storage)', () => {
    expect(create.validate({ ...DRAFT, data: { client: { id: 5 } } }).error).toBeDefined();
    expect(create.validate({ ...DRAFT, data: { notes: 'x'.repeat(2001) } }).error).toBeDefined();
    expect(create.validate({ ...DRAFT, data: { 'Bad-Key': 'x' } }).error).toBeDefined();
  });

  it('bounds the number of fields', () => {
    const data = Object.fromEntries(Array.from({ length: 61 }, (_, index) => [`field_${index}`, 'x']));
    expect(create.validate({ ...DRAFT, data }).error.details[0].message).toBe('Un brouillon compte au plus 60 champs.');
  });

  it('requires the content', () => {
    expect(create.validate({ resource: 'bookings' }).error.details[0].message).toBe('Le contenu du brouillon est requis.');
  });
});

describe('draftValidation — mise à jour et liste', () => {
  it('updates only what is sent (no default title overwriting the current one)', () => {
    expect(update.validate({ data: { client_id: 7 } }).value).toEqual({ data: { client_id: 7 } });
  });

  it('refuses an empty update and a form change', () => {
    expect(update.validate({}).error.details[0].message).toBe('Aucune modification fournie.');
    expect(update.validate({ resource: 'clients' }).error).toBeDefined();
  });

  it('filters the list by known form only', () => {
    expect(list.validate({ resource: 'drivers' }).error).toBeUndefined();
    expect(list.validate({ resource: 'fuel' }).error).toBeDefined();
  });
});
