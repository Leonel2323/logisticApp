const { create, update, list, stats, anomalies, exportQuery, vehicleStatsParams, vehicleStats } = require('../fuelValidation');
const { joiPrefs } = require('../joiMessages');

// Mêmes options que le middleware validate.
const run = (schema, value) => schema.validate(value, { ...joiPrefs, abortEarly: false, stripUnknown: true });
const messages = (result) => result.error?.details.map((detail) => detail.message) ?? [];

// Espace fine insécable : séparateur de milliers de Intl en français (« 1 000 »).
const NNBSP = '\u202f';

const VALID = Object.freeze({
  vehicle_id: 7,
  quantity_liters: 120.5,
  amount: 99600,
  mileage: 152300,
  station: '  Total Bonabéri ',
  transaction_date: '2026-10-12',
});

beforeEach(() => {
  // 15/10/2026 à 23 h 30 à Douala (22 h 30 UTC) : « aujourd'hui » est le 15.
  jest.useFakeTimers({ now: new Date('2026-10-15T22:30:00Z') });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('fuelValidation.create', () => {
  it('accepts a complete refuel, trims the station and converts numeric strings', () => {
    const { error, value } = run(create, { ...VALID, vehicle_id: '7', quantity_liters: '120.5', mileage: '152300' });

    expect(error).toBeUndefined();
    expect(value).toEqual({ ...VALID, station: 'Total Bonabéri' });
  });

  it('keeps the date as a day (AAAA-MM-JJ), never a Date', () => {
    expect(run(create, VALID).value.transaction_date).toBe('2026-10-12');
  });

  it('accepts a refuel without station', () => {
    const { station, ...withoutStation } = VALID;
    expect(run(create, withoutStation).error).toBeUndefined();
    expect(run(create, { ...VALID, station: null }).error).toBeUndefined();
    expect(run(create, { ...VALID, station: '' }).error).toBeUndefined();
  });

  it('requires every mandatory field, with French messages', () => {
    expect(messages(run(create, {}))).toEqual([
      'Le véhicule est requis.',
      'La quantité (en litres) est requise.',
      'Le montant est requis.',
      'Le kilométrage est requis : il sert au calcul du coût au kilomètre et de la consommation.',
      'La date de transaction est requise.',
    ]);
  });

  it('treats null as missing for mandatory fields', () => {
    expect(messages(run(create, { ...VALID, vehicle_id: null, mileage: null }))).toEqual([
      'Le véhicule est requis.',
      'Le kilométrage est requis : il sert au calcul du coût au kilomètre et de la consommation.',
    ]);
  });

  it.each([
    [{ vehicle_id: 0 }, 'Le véhicule doit être désigné par un identifiant valide.'],
    [{ vehicle_id: 1.5 }, 'Le véhicule doit être désigné par un identifiant valide.'],
    [{ vehicle_id: 'abc' }, 'Le véhicule doit être désigné par un identifiant valide.'],
    [{ vehicle_id: 2147483648 }, 'Le véhicule doit être désigné par un identifiant valide.'],
    [{ quantity_liters: 0 }, 'La quantité doit être supérieure à 0 litre.'],
    [{ quantity_liters: -3 }, 'La quantité doit être supérieure à 0 litre.'],
    [{ quantity_liters: 1000.01 }, `La quantité ne peut pas dépasser 1${NNBSP}000 litres par transaction.`],
    [{ quantity_liters: 12.345 }, 'La quantité accepte au plus 2 décimales.'],
    [{ quantity_liters: 'plein' }, 'La quantité doit être un nombre de litres.'],
    [{ amount: 0 }, 'Le montant doit être supérieur à 0 FCFA.'],
    [{ amount: 1e14 }, 'Le montant est trop élevé.'],
    [{ amount: 10.001 }, 'Le montant accepte au plus 2 décimales.'],
    [{ amount: 'cher' }, 'Le montant doit être un nombre.'],
    [{ mileage: -1 }, 'Le kilométrage doit être un nombre entier positif ou nul.'],
    [{ mileage: 100.5 }, 'Le kilométrage doit être un nombre entier positif ou nul.'],
    [{ mileage: 10000000 }, `Le kilométrage ne peut pas dépasser 9${NNBSP}999${NNBSP}999 km.`],
    [{ station: 'S'.repeat(101) }, 'La station ne doit pas dépasser 100 caractères.'],
    [{ station: 42 }, 'La station doit être un texte.'],
    [{ transaction_date: '2026-10-16' }, 'La date de transaction ne peut pas être dans le futur.'],
    [{ transaction_date: '2026-02-30' }, 'La date de transaction doit être une date au format AAAA-MM-JJ.'],
    [{ transaction_date: '12/10/2026' }, 'La date de transaction doit être une date au format AAAA-MM-JJ.'],
  ])('rejects %j', (override, message) => {
    expect(messages(run(create, { ...VALID, ...override }))).toEqual([message]);
  });

  it('accepts the exact limits: 1000 L, 0 km, 2 decimals, today in Douala', () => {
    const { error } = run(create, { ...VALID, quantity_liters: 1000, mileage: 0, amount: 0.01, transaction_date: '2026-10-15' });
    expect(error).toBeUndefined();
  });

  it("follows Douala's calendar, not UTC", () => {
    jest.setSystemTime(new Date('2026-10-15T23:30:00Z')); // 16/10 à 00 h 30 à Douala
    expect(run(create, { ...VALID, transaction_date: '2026-10-16' }).error).toBeUndefined();
  });

  it('ignores fields the client may not set (author, id, deletion)', () => {
    const { error, value } = run(create, { ...VALID, created_by: 1, id: 99, deleted_at: '2026-01-01' });

    expect(error).toBeUndefined();
    expect(value).not.toHaveProperty('created_by');
    expect(value).not.toHaveProperty('id');
    expect(value).not.toHaveProperty('deleted_at');
  });
});

describe('fuelValidation.update', () => {
  it('accepts a single field', () => {
    expect(run(update, { amount: 98000 })).toEqual({ value: { amount: 98000 } });
  });

  it('validates every provided field with the same rules', () => {
    expect(messages(run(update, { quantity_liters: 1200, transaction_date: '2026-10-16' }))).toEqual([
      `La quantité ne peut pas dépasser 1${NNBSP}000 litres par transaction.`,
      'La date de transaction ne peut pas être dans le futur.',
    ]);
  });

  it('refuses an empty body, or one with only unknown fields', () => {
    expect(messages(run(update, {}))).toEqual(['Aucune modification à enregistrer.']);
    expect(messages(run(update, { created_by: 3 }))).toEqual(['Aucune modification à enregistrer.']);
  });

  it('lets the station be cleared', () => {
    expect(run(update, { station: '' }).error).toBeUndefined();
    expect(run(update, { station: null }).error).toBeUndefined();
  });

  it('never applies a default value (a partial PUT rewrites nothing else)', () => {
    expect(run(update, { mileage: 152400 }).value).toEqual({ mileage: 152400 });
  });
});

describe('fuelValidation.list', () => {
  it('defaults to page 1 and 10 rows', () => {
    expect(run(list, {}).value).toEqual({ page: 1, limit: 10 });
  });

  it('accepts every filter from the URL (strings)', () => {
    const { error, value } = run(list, {
      vehicle_id: '1',
      station: ' TOTAL ',
      date_from: '2026-04-01',
      date_to: '2026-04-30',
      search: ' bona ',
      page: '2',
      limit: '20',
    });

    expect(error).toBeUndefined();
    expect(value).toEqual({
      vehicle_id: 1,
      station: 'TOTAL',
      date_from: '2026-04-01',
      date_to: '2026-04-30',
      search: 'bona',
      page: 2,
      limit: 20,
    });
  });

  it('drops empty filters', () => {
    expect(run(list, { station: '', search: '  ' }).value).toEqual({ page: 1, limit: 10 });
  });

  it.each([
    [{ limit: 101 }, 'Le nombre de lignes par page doit être compris entre 1 et 100.'],
    [{ page: 0 }, 'La page doit être un entier supérieur ou égal à 1.'],
    [{ vehicle_id: 'x' }, 'Le véhicule doit être désigné par un identifiant valide.'],
    [{ date_from: '2026-13-01' }, 'La date de début doit être une date au format AAAA-MM-JJ.'],
    [{ date_to: 'hier' }, 'La date de fin doit être une date au format AAAA-MM-JJ.'],
    [{ search: 'x'.repeat(101) }, 'La recherche ne doit pas dépasser 100 caractères.'],
  ])('rejects %j', (query, message) => {
    expect(messages(run(list, query))).toEqual([message]);
  });

  it('refuses a period that ends before it starts, but accepts a single day', () => {
    expect(messages(run(list, { date_from: '2026-04-30', date_to: '2026-04-01' }))).toEqual([
      'La date de début ne peut pas être postérieure à la date de fin.',
    ]);
    expect(run(list, { date_from: '2026-04-01', date_to: '2026-04-01' }).error).toBeUndefined();
  });

  it('accepts future dates in filters (a period may include today)', () => {
    expect(run(list, { date_to: '2026-12-31' }).error).toBeUndefined();
  });
});

describe('fuelValidation.stats and anomalies', () => {
  it('stats take the same filters, without pagination', () => {
    expect(run(stats, { vehicle_id: '7', date_from: '2026-04-01', page: 2 }).value).toEqual({
      vehicle_id: 7,
      date_from: '2026-04-01',
    });
    expect(messages(run(stats, { date_from: '2026-05-01', date_to: '2026-04-01' }))).toEqual([
      'La date de début ne peut pas être postérieure à la date de fin.',
    ]);
  });

  it('anomalies take the filters and the pagination', () => {
    expect(run(anomalies, { vehicle_id: '7' }).value).toEqual({ vehicle_id: 7, page: 1, limit: 10 });
  });
});

describe('fuelValidation.vehicleStats', () => {
  it('requires a valid vehicle id in the path', () => {
    expect(run(vehicleStatsParams, { vehicleId: '7' }).value).toEqual({ vehicleId: 7 });
    expect(messages(run(vehicleStatsParams, { vehicleId: 'abc' }))).toEqual(["L'identifiant du véhicule doit être un entier positif."]);
    expect(messages(run(vehicleStatsParams, { vehicleId: '2147483648' }))).toEqual(["L'identifiant du véhicule est trop grand."]);
  });

  it('defaults to 12 months, between 1 and 24', () => {
    expect(run(vehicleStats, {}).value).toEqual({ months: 12 });
    expect(run(vehicleStats, { months: '24' }).value).toEqual({ months: 24 });
    expect(messages(run(vehicleStats, { months: 25 }))).toEqual(['La période doit être comprise entre 1 et 24 mois.']);
    expect(messages(run(vehicleStats, { months: 0 }))).toEqual(['La période doit être comprise entre 1 et 24 mois.']);
  });
});

describe('fuelValidation.exportQuery', () => {
  it('takes the list filters and the suspicious flag, never the pagination', () => {
    expect(run(exportQuery, { vehicle_id: '7', suspicious: 'true', page: '2', limit: '50' }).value).toEqual({ vehicle_id: 7, suspicious: true });
    expect(run(exportQuery, {}).value).toEqual({});
  });

  it('rejects a malformed flag and an inverted period', () => {
    expect(messages(run(exportQuery, { suspicious: 'peut-être' }))).toEqual(['Le filtre « suspectes » doit valoir true ou false.']);
    expect(messages(run(exportQuery, { date_from: '2026-05-01', date_to: '2026-04-01' }))).toEqual([
      'La date de début ne peut pas être postérieure à la date de fin.',
    ]);
  });
});
