const { create, update, list } = require('../containerValidation');
const { joiPrefs } = require('../joiMessages');

// Mêmes options que le middleware validate.
const OPTIONS = { ...joiPrefs, abortEarly: false, stripUnknown: true };
const VALID = { container_number: 'MSCU1234567', type: '40FT', state: 'PLEIN', booking_id: 10 };

describe('container_number', () => {
  it('normalizes the number: upper case, without spaces nor dashes', () => {
    const { error, value } = create.validate({ ...VALID, container_number: ' mscu 123456-7 ' }, OPTIONS);

    expect(error).toBeUndefined();
    expect(value.container_number).toBe('MSCU1234567');
  });

  it('refuses other characters with a French message', () => {
    const { error } = create.validate({ ...VALID, container_number: 'MSCU#123' }, OPTIONS);

    expect(error.details[0].message).toBe('Le numéro de conteneur doit être alphanumérique.');
  });

  it('checks the length after normalization', () => {
    const tooShort = create.validate({ ...VALID, container_number: 'AB-1' }, OPTIONS);
    const tooLong = create.validate({ ...VALID, container_number: 'A'.repeat(51) }, OPTIONS);

    expect(tooShort.error.details[0].message).toBe('Le numéro de conteneur doit contenir au moins 4 caractères.');
    expect(tooLong.error.details[0].message).toBe('Le numéro de conteneur ne doit pas dépasser 50 caractères.');
  });

  it('is still required on creation', () => {
    const missing = create.validate({ ...VALID, container_number: undefined }, OPTIONS);
    const blank = create.validate({ ...VALID, container_number: '   ' }, OPTIONS);

    expect(missing.error.details[0].message).toBe('Le numéro de conteneur est requis.');
    expect(blank.error.details[0].message).toBe('Le numéro de conteneur est requis.');
  });
});

describe('update', () => {
  it('refuses an empty body (400) instead of reaching the database', () => {
    const { error } = update.validate({}, OPTIONS);

    expect(error.details[0].message).toBe('Aucune modification à enregistrer.');
  });

  it('refuses a body made only of unknown fields, once they are stripped', () => {
    const { error } = update.validate({ created_by: 1, is_processed: true }, OPTIONS);

    expect(error.details[0].message).toBe('Aucune modification à enregistrer.');
  });

  it('accepts a partial update and normalizes a new number', () => {
    const { error, value } = update.validate({ container_number: 'mscu1234567' }, OPTIONS);

    expect(error).toBeUndefined();
    expect(value).toEqual({ container_number: 'MSCU1234567' });
  });
});

describe('list', () => {
  it('shows 10 rows by default, 100 at most', () => {
    expect(list.validate({}, OPTIONS).value).toEqual({ page: 1, limit: 10 });
    expect(list.validate({ limit: 101 }, OPTIONS).error).toBeDefined();
  });

  it('accepts a trimmed search of 100 characters at most', () => {
    expect(list.validate({ search: '  MSCU  ' }, OPTIONS).value.search).toBe('MSCU');
    expect(list.validate({ search: 'A'.repeat(101) }, OPTIONS).error).toBeDefined();
  });

  it('filters on the 40HC type and on the category', () => {
    const { error, value } = list.validate({ type: '40HC', category: 'reefer' }, OPTIONS);

    expect(error).toBeUndefined();
    expect(value).toMatchObject({ type: '40HC', category: 'reefer' });
    expect(list.validate({ category: 'citerne' }, OPTIONS).error).toBeDefined();
  });

  it('filters on the last movement: on the yard (IN) or out (OUT)', () => {
    expect(list.validate({ movement: 'IN' }, OPTIONS).value.movement).toBe('IN');
    expect(list.validate({ movement: 'OUT' }, OPTIONS).value.movement).toBe('OUT');
    expect(list.validate({ movement: 'in' }, OPTIONS).error).toBeDefined();
    expect(list.validate({ movement: 'SORTIE' }, OPTIONS).error).toBeDefined();
  });
});

describe('type', () => {
  it.each(['40HC', '40FT', '20FT', '10FT'])('accepts %s', (type) => {
    expect(create.validate({ ...VALID, type }, OPTIONS).error).toBeUndefined();
  });

  it('refuses another type with the list of allowed values', () => {
    const { error } = create.validate({ ...VALID, type: '45HC' }, OPTIONS);

    expect(error.details[0].message).toBe('Le type doit être 40HC, 40FT, 20FT ou 10FT.');
  });
});

describe('category', () => {
  it.each(['standard', 'reefer', 'open_top', 'flat_rack', 'conteneur_citerne'])('accepts %s', (category) => {
    expect(create.validate({ ...VALID, category }, OPTIONS).error).toBeUndefined();
  });

  it('is optional on creation: the database applies « standard »', () => {
    const { error, value } = create.validate(VALID, OPTIONS);

    expect(error).toBeUndefined();
    expect(value).not.toHaveProperty('category');
  });

  it('refuses an unknown category with a French message', () => {
    const { error } = create.validate({ ...VALID, category: 'citerne' }, OPTIONS);

    expect(error.details[0].message).toBe(
      'La catégorie doit être standard, reefer, open_top, flat_rack ou conteneur_citerne.'
    );
  });

  it('can be the only field of an update', () => {
    expect(update.validate({ category: 'reefer' }, OPTIONS).error).toBeUndefined();
  });
});

describe('expéditeur et destinataire', () => {
  it('accepts a consignee client, distinct from the sender (both optional)', () => {
    const { error, value } = create.validate({ ...VALID, client_id: 5, consignee_client_id: 9 }, OPTIONS);

    expect(error).toBeUndefined();
    expect(value).toMatchObject({ client_id: 5, consignee_client_id: 9 });
    expect(create.validate(VALID, OPTIONS).error).toBeUndefined();
  });

  it('lets an update remove the consignee (null)', () => {
    expect(update.validate({ consignee_client_id: null }, OPTIONS).error).toBeUndefined();
  });

  it('refuses an identifier beyond the PostgreSQL integer range, in French', () => {
    const { error } = create.validate({ ...VALID, consignee_client_id: 3000000000 }, OPTIONS);

    expect(error.details[0].message).toBe("L'identifiant du client destinataire est trop grand.");
  });
});

describe('lifecycle', () => {
  it('filters the list by status', () => {
    ['en_attente', 'en_cours', 'traite'].forEach((status) => expect(list.validate({ status }, OPTIONS).error).toBeUndefined());
    expect(list.validate({ status: 'perdu' }, OPTIONS).error).toBeDefined();
  });

  it('never accepts a status, a processing flag or a movement from a creation or an update', () => {
    const entry = { status: 'traite', is_processed: true, last_movement_type: 'OUT', departure_datetime: '2026-10-01T10:00:00Z' };

    expect(create.validate({ ...VALID, ...entry }, OPTIONS).value).toEqual(expect.not.objectContaining({ status: 'traite' }));
    ['status', 'is_processed', 'last_movement_type', 'departure_datetime'].forEach((field) => {
      expect(create.validate({ ...VALID, ...entry }, OPTIONS).value).not.toHaveProperty(field);
      expect(update.validate({ merchandise: 'Café', ...entry }, OPTIONS).value).not.toHaveProperty(field);
    });
  });
});

describe('arrival', () => {
  it('can be given at creation (the date of the IN movement)', () => {
    const { error, value } = create.validate({ ...VALID, arrival_datetime: '2026-10-19T08:30:00.000Z' }, OPTIONS);

    expect(error).toBeUndefined();
    expect(value.arrival_datetime).toBeInstanceOf(Date);
  });

  it('cannot be changed afterwards: it is recorded as a movement, and the history is append-only', () => {
    const { error } = update.validate({ arrival_datetime: '2026-10-19T08:30:00.000Z' }, OPTIONS);

    expect(error.details.map((detail) => detail.message)).toEqual([
      "L'arrivée est enregistrée avec le conteneur : elle ne peut plus être modifiée.",
    ]);
  });

  it('still lets the other fields change, and refuses an arrival sent with them', () => {
    expect(update.validate({ merchandise: 'Café' }, OPTIONS).error).toBeUndefined();
    expect(update.validate({ merchandise: 'Café', arrival_datetime: '2026-10-19T08:30:00.000Z' }, OPTIONS).error).toBeDefined();
  });
});
