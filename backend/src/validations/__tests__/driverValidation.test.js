const { create, update, list, missions, expiring, assignVehicle, unassignVehicle } = require('../driverValidation');
const { joiPrefs } = require('../joiMessages');

// Mêmes options que le middleware validate.
const check = (schema, value) => schema.validate(value, { ...joiPrefs, abortEarly: false, stripUnknown: true });
const messages = (result) => result.error.details.map((detail) => detail.message);

const BASE = {
  first_name: 'Jean',
  last_name: 'Mbarga',
  permit_number: 'CM-PL-000001',
  permit_category: 'C',
  permit_expiry: '2027-06-30',
};

describe('create', () => {
  it('accepts a complete driver and defaults the status to actif', () => {
    const { error, value } = check(create, BASE);

    expect(error).toBeUndefined();
    expect(value).toEqual({ ...BASE });
  });

  it('keeps an explicit status', () => {
    expect(check(create, { ...BASE, status: 'inactif' }).value.status).toBe('inactif');
  });

  it.each(['first_name', 'last_name', 'permit_number', 'permit_category', 'permit_expiry'])('requires %s', (field) => {
    const { [field]: omitted, ...rest } = BASE;

    expect(omitted).toBeDefined();
    expect(check(create, rest).error).toBeDefined();
  });

  it('explains what is missing, in French', () => {
    const result = check(create, {});

    expect(messages(result)).toEqual([
      'Le prénom est requis.',
      'Le nom est requis.',
      'Le numéro de permis est requis.',
      'La catégorie du permis est requise.',
      "La date d'expiration du permis est requise.",
    ]);
  });

  it('ignores unknown fields, including ones that must not be written', () => {
    const { value } = check(create, { ...BASE, id: 1, deleted_at: '2020-01-01', vehicle_id: 3 });

    expect(value).not.toHaveProperty('id');
    expect(value).not.toHaveProperty('deleted_at');
    expect(value).not.toHaveProperty('vehicle_id');
  });
});

describe('names', () => {
  it('trims them', () => {
    expect(check(create, { ...BASE, first_name: '  Jean ', last_name: ' Mbarga  ' }).value).toMatchObject({
      first_name: 'Jean',
      last_name: 'Mbarga',
    });
  });

  it.each([
    [{ first_name: 'J' }, 'Le prénom doit contenir au moins 2 caractères.'],
    [{ first_name: ' ' }, 'Le prénom ne doit pas être vide.'],
    [{ first_name: 'J'.repeat(101) }, 'Le prénom ne doit pas dépasser 100 caractères.'],
    [{ last_name: 'M' }, 'Le nom doit contenir au moins 2 caractères.'],
    [{ last_name: 'M'.repeat(101) }, 'Le nom ne doit pas dépasser 100 caractères.'],
    [{ first_name: 12 }, 'Le prénom doit être une chaîne de caractères.'],
  ])('refuses %j', (patch, message) => {
    expect(messages(check(create, { ...BASE, ...patch }))).toEqual([message]);
  });
});

describe('phone', () => {
  it('accepts a raw phone input (driverModel converts it to E.164)', () => {
    const { error, value } = check(create, { ...BASE, phone: ' +237 699-00-11-22 ' });

    expect(error).toBeUndefined();
    expect(value.phone).toBe('+237 699-00-11-22');
  });

  it('rejects a phone longer than 30 characters (raw input)', () => {
    expect(messages(check(create, { ...BASE, phone: '6'.repeat(31) }))).toEqual([
      'Le numéro de téléphone ne doit pas dépasser 30 caractères.',
    ]);
  });

  it('allows an empty or null phone and updating the phone alone', () => {
    expect(check(create, { ...BASE, phone: '' }).error).toBeUndefined();
    expect(check(create, { ...BASE, phone: null }).error).toBeUndefined();
    expect(check(update, { phone: '699001122' }).error).toBeUndefined();
  });
});

describe('email', () => {
  it('accepts an address, an empty value or null', () => {
    expect(check(create, { ...BASE, email: 'jean@sobro.cm' }).error).toBeUndefined();
    expect(check(create, { ...BASE, email: '' }).error).toBeUndefined();
    expect(check(create, { ...BASE, email: null }).error).toBeUndefined();
  });

  it('refuses an invalid address in French', () => {
    expect(messages(check(create, { ...BASE, email: 'pas-un-email' }))).toEqual(["L'adresse e-mail n'est pas valide."]);
  });

  it('refuses an address over 255 characters', () => {
    const long = `${'a'.repeat(250)}@sobro.cm`;

    expect(messages(check(create, { ...BASE, email: long }))).toEqual(expect.arrayContaining([expect.stringContaining('255')]));
  });
});

describe('permit number', () => {
  it('is normalized: uppercase, no space', () => {
    expect(check(create, { ...BASE, permit_number: ' cm-pl 000001 ' }).value.permit_number).toBe('CM-PL000001');
  });

  it.each(['AB', 'CM_PL_1', 'CM.PL.1', 'A'.repeat(51), '-ABC', 'é'.repeat(4)])('refuses %p', (permit_number) => {
    const result = check(create, { ...BASE, permit_number });

    expect(result.error).toBeDefined();
    expect(messages(result)[0]).toMatch(/^Le numéro de permis/);
  });
});

describe('permit category', () => {
  it.each(['A', 'B', 'C', 'D', 'E'])('accepts %s', (permit_category) => {
    expect(check(create, { ...BASE, permit_category }).error).toBeUndefined();
  });

  it('accepts a lowercase letter and stores it uppercase', () => {
    expect(check(create, { ...BASE, permit_category: 'b' }).value.permit_category).toBe('B');
  });

  it.each(['F', 'AB', '', '1'])('refuses %p with the list of valid values', (permit_category) => {
    const result = check(create, { ...BASE, permit_category });

    expect(result.error).toBeDefined();
    if (permit_category !== '') expect(messages(result)).toEqual(['La catégorie du permis doit être A, B, C, D ou E.']);
  });
});

describe('permit expiry', () => {
  it('stays a plain YYYY-MM-DD string (never converted to a Date)', () => {
    const { value } = check(create, BASE);

    expect(value.permit_expiry).toBe('2027-06-30');
  });

  it.each(['2027-02-29', '2027-13-01', '30/06/2027', '2027-6-30', 'demain', '2027-06-30T00:00:00Z', 20270630])(
    'refuses %p',
    (permit_expiry) => {
      const result = check(create, { ...BASE, permit_expiry });

      expect(result.error).toBeDefined();
      expect(messages(result)).toEqual([expect.stringContaining("La date d'expiration")]);
    }
  );

  it('does not judge the date itself (past, too far): the model knows the day in Douala', () => {
    expect(check(create, { ...BASE, permit_expiry: '2001-01-01' }).error).toBeUndefined();
  });
});

describe('status', () => {
  it('refuses an unknown value, listing the valid ones', () => {
    expect(messages(check(create, { ...BASE, status: 'suspendu' }))).toEqual(['Le statut doit être actif ou inactif.']);
  });
});

describe('update', () => {
  it('accepts a partial payload', () => {
    expect(check(update, { first_name: 'Paul' }).error).toBeUndefined();
    expect(check(update, { permit_expiry: '2029-01-01' }).error).toBeUndefined();
    expect(check(update, { status: 'inactif' }).error).toBeUndefined();
  });

  it('refuses an empty payload (nothing to save)', () => {
    expect(messages(check(update, {}))).toEqual(['Aucune modification à enregistrer.']);
    expect(messages(check(update, { unknown: 1 }))).toEqual(['Aucune modification à enregistrer.']);
  });

  it('does not set a default status (an absent status must not be rewritten)', () => {
    expect(check(update, { first_name: 'Paul' }).value).toEqual({ first_name: 'Paul' });
  });

  it('applies the same rules as creation', () => {
    expect(messages(check(update, { permit_category: 'Z' }))).toEqual(['La catégorie du permis doit être A, B, C, D ou E.']);
    expect(messages(check(update, { first_name: 'J' }))).toEqual(['Le prénom doit contenir au moins 2 caractères.']);
  });

  it('refuses to blank a permit field (the model repeats the rule)', () => {
    expect(check(update, { permit_number: '' }).error).toBeDefined();
    expect(check(update, { permit_expiry: null }).error).toBeDefined();
  });
});

describe('list', () => {
  it('accepts no parameter at all, without adding defaults (the controller then keeps the plain list)', () => {
    const { error, value } = check(list, {});

    expect(error).toBeUndefined();
    expect(value).toEqual({});
  });

  it('accepts every filter and converts the query-string types', () => {
    const { error, value } = check(list, {
      status: 'actif',
      permit_category: 'c',
      permit_status: 'expiring',
      has_vehicle: 'false',
      search: '  mbarga ',
      page: '2',
      limit: '20',
    });

    expect(error).toBeUndefined();
    expect(value).toEqual({
      status: 'actif',
      permit_category: 'C',
      permit_status: 'expiring',
      has_vehicle: false,
      search: 'mbarga',
      page: 2,
      limit: 20,
    });
  });

  it('treats an empty search as absent', () => {
    expect(check(list, { search: '' }).value).toEqual({});
  });

  it.each([
    [{ status: 'x' }, 'Le statut doit être actif ou inactif.'],
    [{ permit_category: 'Z' }, 'La catégorie du permis doit être A, B, C, D ou E.'],
    [{ permit_status: 'x' }, "L'état du permis doit être expired, expiring, valid ou none."],
    [{ has_vehicle: 'peut-être' }, 'Le filtre véhicule doit valoir true ou false.'],
    [{ search: 'a'.repeat(101) }, 'La recherche ne doit pas dépasser 100 caractères.'],
    [{ page: '0' }, 'La page doit être un entier supérieur ou égal à 1.'],
    [{ page: 'abc' }, 'La page doit être un entier supérieur ou égal à 1.'],
    [{ limit: '101' }, 'Le nombre de lignes par page doit être compris entre 1 et 100.'],
    [{ limit: '0' }, 'Le nombre de lignes par page doit être compris entre 1 et 100.'],
  ])('refuses %j', (query, message) => {
    expect(messages(check(list, query))).toEqual([message]);
  });
});

describe('missions', () => {
  it('defaults to page 1 with 10 rows', () => {
    expect(check(missions, {}).value).toEqual({ page: 1, limit: 10 });
  });

  it('refuses a page size over 100', () => {
    expect(check(missions, { limit: '500' }).error).toBeDefined();
  });
});

describe('expiring', () => {
  it('defaults to 30 days', () => {
    expect(check(expiring, {}).value).toEqual({ days: 30 });
  });

  it('accepts 1 to 365 days', () => {
    expect(check(expiring, { days: '90' }).value).toEqual({ days: 90 });
    expect(check(expiring, { days: '365' }).error).toBeUndefined();
  });

  it.each(['0', '366', '1.5', 'abc', '-3'])('refuses %p', (days) => {
    expect(messages(check(expiring, { days }))).toEqual(['Le délai doit être un nombre entier de jours compris entre 1 et 365.']);
  });
});

describe('assignVehicle', () => {
  it('requires a vehicle', () => {
    expect(messages(check(assignVehicle, {}))).toEqual(['Le véhicule est requis.']);
    expect(messages(check(assignVehicle, { vehicle_id: null }))).toEqual(['Le véhicule est requis.']);
  });

  it('accepts an id and an optional note', () => {
    const { error, value } = check(assignVehicle, { vehicle_id: '7', reason: '  Remplacement  ' });

    expect(error).toBeUndefined();
    expect(value).toEqual({ vehicle_id: 7, reason: 'Remplacement' });
  });

  it.each([0, -1, 1.5, 'abc', 2147483648])('refuses the vehicle id %p', (vehicle_id) => {
    expect(messages(check(assignVehicle, { vehicle_id }))).toEqual(['Le véhicule doit être désigné par un identifiant valide.']);
  });

  it('refuses a note over 500 characters', () => {
    expect(messages(check(assignVehicle, { vehicle_id: 7, reason: 'x'.repeat(501) }))).toEqual([
      'La note ne doit pas dépasser 500 caractères.',
    ]);
  });
});

describe('unassignVehicle', () => {
  it('accepts an empty payload or a note', () => {
    expect(check(unassignVehicle, {}).error).toBeUndefined();
    expect(check(unassignVehicle, { reason: 'Fin de contrat' }).value).toEqual({ reason: 'Fin de contrat' });
  });
});
