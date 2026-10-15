jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const fuelModel = require('../fuelModel');

// Espace fine insécable : séparateur de milliers de Intl en français (« 152 300 »).
const NNBSP = '\u202f';

// Ligne telle que PostgreSQL la renvoie : numeric en texte, date en AAAA-MM-JJ.
const ROW = Object.freeze({
  id: 31,
  vehicle_id: 7,
  quantity_liters: '120.00',
  amount: '99600.00',
  mileage: 152300,
  station: 'Total Bonabéri',
  transaction_date: '2026-10-12',
  created_at: '2026-10-12T09:00:00.000Z',
  updated_at: '2026-10-12T09:00:00.000Z',
  created_by: 2,
  previous_mileage: 151900,
  distance_km: 400,
  cost_per_liter: '830.0000000000000000',
  cost_per_km: '249.0000000000000000',
  consumption_l_per_100km: '30.0000000000000000',
  reference_consumption: '29.5000000000000000',
  reference_cost_per_liter: '828.5000000000000000',
  high_consumption: false,
  high_price: false,
  vehicle_plate_number: 'TRSRLT0018',
  vehicle_type: 'TRACTEUR',
  vehicle_brand: 'Mercedes',
  vehicle_model: 'Actros',
  vehicle_deleted_at: null,
  recorded_by_name: 'Awa Ndiaye',
});

const TRANSACTION = Object.freeze({
  id: 31,
  vehicle_id: 7,
  quantity_liters: 120,
  amount: 99600,
  mileage: 152300,
  station: 'Total Bonabéri',
  transaction_date: '2026-10-12',
  created_at: '2026-10-12T09:00:00.000Z',
  updated_at: '2026-10-12T09:00:00.000Z',
  created_by: 2,
  previous_mileage: 151900,
  distance_km: 400,
  cost_per_liter: 830,
  cost_per_km: 249,
  consumption_l_per_100km: 30,
  vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR', brand: 'Mercedes', model: 'Actros', is_deleted: false },
  recorded_by: 'Awa Ndiaye',
  anomalies: [],
});

const VEHICLE = Object.freeze({ id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR', mileage: 152000, deleted_at: null });

// Requêtes reconnues par leur SQL compilé (vrai dialecte PostgreSQL de Knex).
const ENRICHED_COUNT = /^with "h" as .* select count\(\*\) as "count" from "x" as "t"/s;
const ENRICHED_ROWS = /^with "h" as .* select "t"\."id"/s;
const STATS = /^with "h" as .*count\(\*\)::int AS count/s;
const MONTHLY = /to_char\(t\.transaction_date, 'YYYY-MM'\)/;
const LOCK_VEHICLE = /^select \* from "vehicles" where "id" = \$1 and "deleted_at" is null limit \$2 for update$/;
const ACTIVE_VEHICLE = /^select "id", "plate_number", "type", "brand", "model", "mileage" from "vehicles"/;
const PREVIOUS = /^select "id", "mileage", "transaction_date" from "fuel_transactions" .*"transaction_date" < \$\d/;
const NEXT = /^select "id", "mileage", "transaction_date" from "fuel_transactions" .*"transaction_date" > \$\d/;
const LAST = /^select "id", "mileage", "transaction_date" from "fuel_transactions" .*order by "transaction_date" desc/;
const CURRENT = /^select \* from "fuel_transactions" where "id" = \$1 and "deleted_at" is null limit \$2 for update$/;
const INSERT = /^insert into "fuel_transactions"/;
const UPDATE_FUEL = /^update "fuel_transactions"/;
const UPDATE_VEHICLE = /^update "vehicles"/;

const VALID_INPUT = Object.freeze({
  vehicle_id: 7,
  quantity_liters: 120,
  amount: 99600,
  mileage: 152300,
  station: '  Total Bonabéri ',
  transaction_date: '2026-10-12',
});

afterEach(() => {
  db.fake.reset();
  jest.useRealTimers();
});

/** Fige l'horloge sans bloquer setImmediate (le faux client y répond). */
function freezeTime(iso) {
  jest.useFakeTimers({ now: new Date(iso), doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
}

const lastQuery = (pattern) => db.fake.find(pattern).at(-1);

// ---------------------------------------------------------------------------
// findAll
// ---------------------------------------------------------------------------

describe('findAll', () => {
  it('returns a page of transactions with vehicle, computed costs and author', async () => {
    db.fake.when(ENRICHED_COUNT, [{ count: '1' }]).when(ENRICHED_ROWS, [ROW]);

    const result = await fuelModel.findAll();

    expect(result).toEqual({ data: [TRANSACTION], pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } });
  });

  it('pages 10 rows by default, 100 at most, newest first', async () => {
    db.fake.when(ENRICHED_COUNT, [{ count: '0' }]);

    await fuelModel.findAll();
    const first = lastQuery(ENRICHED_ROWS);
    // Knex n'écrit pas « offset 0 ».
    expect(first.sql).toMatch(/order by t\.transaction_date DESC, t\.mileage DESC, t\.id DESC limit \$\d+$/);
    expect(first.bindings.at(-1)).toBe(10);

    await fuelModel.findAll({ page: 3, limit: 500 });
    expect(lastQuery(ENRICHED_ROWS).bindings.slice(-2)).toEqual([100, 200]);
  });

  it('computes costs over the whole active history, before filtering', async () => {
    db.fake.when(ENRICHED_COUNT, [{ count: '0' }]);

    await fuelModel.findAll({ vehicle_id: 7, date_from: '2026-10-01', date_to: '2026-10-31' });

    const { sql } = lastQuery(ENRICHED_ROWS);
    const history = sql.slice(0, sql.indexOf(' select "t"."id"'));
    expect(history).toMatch(/"f"\."deleted_at" is null/);
    expect(history).toMatch(/lag\(f\.mileage\) OVER \(PARTITION BY f\.vehicle_id ORDER BY f\.transaction_date, f\.mileage, f\.id\)/);
    // Le filtre de période s'applique après le calcul : la première ligne garde sa distance.
    expect(history).not.toMatch(/transaction_date" >=/);
    expect(sql.indexOf('"t"."transaction_date" >=')).toBeGreaterThan(sql.indexOf(' select "t"."id"'));
  });

  it('filters by vehicle, station, period and search (station or plate)', async () => {
    db.fake.when(ENRICHED_COUNT, [{ count: '0' }]);

    await fuelModel.findAll({
      vehicle_id: 7,
      station: ' total bonabéri ',
      date_from: '2026-10-01',
      date_to: '2026-10-31',
      search: 'lt-00',
    });

    const { sql, bindings } = lastQuery(ENRICHED_COUNT);
    expect(sql).toMatch(/"t"\."vehicle_id" = \$\d+/);
    expect(sql).toMatch(/lower\(t\.station\) = lower\(\$\d+\)/);
    expect(sql).toMatch(/"t"\."transaction_date" >= \$\d+ and "t"\."transaction_date" <= \$\d+/);
    expect(sql).toMatch(/"t"\."station" ilike \$\d+ or "v"\."plate_number" ilike \$\d+/);
    expect(bindings).toEqual(expect.arrayContaining([7, 'total bonabéri', '2026-10-01', '2026-10-31', '%lt-00%', '%LT00%']));
  });

  it('escapes LIKE wildcards in the search', async () => {
    db.fake.when(ENRICHED_COUNT, [{ count: '0' }]);

    await fuelModel.findAll({ search: '50%_' });

    expect(lastQuery(ENRICHED_COUNT).bindings).toContain('%50\\%\\_%');
  });

  it('ignores invalid filters instead of failing (hand-edited URL)', async () => {
    db.fake.when(ENRICHED_COUNT, [{ count: '0' }]);

    await fuelModel.findAll({ vehicle_id: 'abc', date_from: '2026-02-30', date_to: 'demain', search: '   ', station: '' });

    // Seuls les 4 seuils d'anomalie et la limite de first() sont liés : aucun filtre.
    const { sql, bindings } = lastQuery(ENRICHED_COUNT);
    expect(bindings).toEqual([2, 3, 1.5, 3, 1]);
    expect(sql).not.toMatch(/ilike|lower\(t\.station\)/);
  });

  it('binds the anomaly thresholds (×2 consumption, ×1.5 price, 3 references)', async () => {
    db.fake.when(ENRICHED_COUNT, [{ count: '0' }]);

    await fuelModel.findAll();

    const { sql, bindings } = lastQuery(ENRICHED_ROWS);
    expect(sql).toMatch(/RANGE BETWEEN interval '90 days' PRECEDING AND CURRENT ROW EXCLUDE CURRENT ROW/);
    expect(sql).toMatch(/ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING EXCLUDE CURRENT ROW/);
    expect(bindings.slice(0, 4)).toEqual([2, 3, 1.5, 3]);
  });

  it('leaves per-km figures empty for a first refuel or a zero distance', async () => {
    db.fake
      .when(ENRICHED_COUNT, [{ count: '1' }])
      .when(ENRICHED_ROWS, [{ ...ROW, previous_mileage: null, distance_km: null, cost_per_km: null, consumption_l_per_100km: null }]);

    const { data } = await fuelModel.findAll();

    expect(data[0]).toMatchObject({ previous_mileage: null, distance_km: null, cost_per_km: null, consumption_l_per_100km: null });
  });

  it('describes each anomaly with a code, a French message and the figures', async () => {
    db.fake.when(ENRICHED_COUNT, [{ count: '1' }]).when(ENRICHED_ROWS, [
      {
        ...ROW,
        consumption_l_per_100km: '68.4',
        reference_consumption: '29.7',
        cost_per_liter: '1250',
        reference_cost_per_liter: '780',
        high_consumption: true,
        high_price: true,
      },
    ]);

    const { data } = await fuelModel.findAll();

    expect(data[0].anomalies).toEqual([
      {
        code: 'consommation_elevee',
        message: 'Consommation de 68,4 L/100 km : 2,3 fois la moyenne de ce véhicule (29,7 L/100 km).',
        value: 68.4,
        reference: 29.7,
        ratio: 2.3,
      },
      {
        code: 'prix_litre_eleve',
        message: `Prix du litre de 1${NNBSP}250 FCFA : 1,6 fois la moyenne de la flotte sur 90 jours (780 FCFA).`,
        value: 1250,
        reference: 780,
        ratio: 1.6,
      },
    ]);
  });

  it('keeps the plate of a deleted vehicle and flags it', async () => {
    db.fake
      .when(ENRICHED_COUNT, [{ count: '1' }])
      .when(ENRICHED_ROWS, [{ ...ROW, vehicle_deleted_at: '2026-10-14T10:00:00.000Z' }]);

    const { data } = await fuelModel.findAll();

    expect(data[0].vehicle).toEqual({ ...TRANSACTION.vehicle, is_deleted: true });
  });
});

// ---------------------------------------------------------------------------
// findById
// ---------------------------------------------------------------------------

describe('findById', () => {
  it('returns null for a missing or deleted transaction', async () => {
    expect(await fuelModel.findById(99)).toBeNull();
    expect(lastQuery(ENRICHED_ROWS).sql).toMatch(/where "t"\."id" = \$\d+/);
  });

  it('returns the transaction with its vehicle, current driver (full phone) and odometer', async () => {
    db.fake.when(ENRICHED_ROWS, [
      {
        ...ROW,
        vehicle_mileage: 152300,
        driver_id: 12,
        driver_first_name: 'Jean',
        driver_last_name: 'Mbarga',
        driver_phone: '+237699001122',
      },
    ]);

    const transaction = await fuelModel.findById(31);

    expect(transaction).toEqual({
      ...TRANSACTION,
      vehicle: {
        ...TRANSACTION.vehicle,
        mileage: 152300,
        driver: { id: 12, first_name: 'Jean', last_name: 'Mbarga', full_name: 'Jean Mbarga', phone: '+237699001122' },
      },
    });
  });

  it('reports a vehicle without driver as driver: null', async () => {
    db.fake.when(ENRICHED_ROWS, [{ ...ROW, vehicle_mileage: null, driver_id: null }]);

    const transaction = await fuelModel.findById(31);

    expect(transaction.vehicle).toEqual({ ...TRANSACTION.vehicle, mileage: null, driver: null });
  });
});

// ---------------------------------------------------------------------------
// create
// ---------------------------------------------------------------------------

describe('create', () => {
  beforeEach(() => freezeTime('2026-10-15T10:00:00Z'));

  const happyPath = () =>
    db.fake
      .when(LOCK_VEHICLE, [VEHICLE])
      .when(PREVIOUS, [{ id: 30, mileage: 151900, transaction_date: '2026-10-05' }])
      .when(NEXT, [])
      .when(INSERT, [{ id: 31 }])
      .when(ENRICHED_ROWS, [{ ...ROW, vehicle_mileage: 152300, driver_id: null }]);

  it.each([
    [{ vehicle_id: undefined }, 'Le véhicule est obligatoire.'],
    [{ vehicle_id: 'abc' }, 'Véhicule invalide : sélectionnez un véhicule de la liste.'],
    [{ quantity_liters: undefined }, 'La quantité (en litres) est obligatoire.'],
    [{ quantity_liters: 'beaucoup' }, 'La quantité doit être un nombre de litres.'],
    [{ quantity_liters: 0 }, 'La quantité doit être supérieure à 0 litre.'],
    [{ quantity_liters: -5 }, 'La quantité doit être supérieure à 0 litre.'],
    [{ quantity_liters: 1000.01 }, `La quantité ne peut pas dépasser 1${NNBSP}000 litres par transaction (saisie : 1${NNBSP}000,01 L).`],
    [{ quantity_liters: 12.345 }, 'La quantité accepte au plus 2 décimales.'],
    [{ amount: null }, 'Le montant est obligatoire.'],
    [{ amount: 0 }, 'Le montant doit être supérieur à 0 FCFA.'],
    [{ amount: 1e14 }, 'Le montant est trop élevé.'],
    [{ amount: 10.001 }, 'Le montant accepte au plus 2 décimales.'],
    [{ mileage: undefined }, "Le kilométrage est obligatoire : il sert au calcul du coût au kilomètre et de la consommation."],
    [{ mileage: -1 }, 'Le kilométrage doit être un nombre entier positif ou nul.'],
    [{ mileage: 1500.5 }, 'Le kilométrage doit être un nombre entier positif ou nul.'],
    [{ mileage: 10000000 }, `Le kilométrage ne peut pas dépasser 9${NNBSP}999${NNBSP}999 km.`],
    [{ transaction_date: undefined }, 'La date de transaction est obligatoire.'],
    [{ transaction_date: '2026-02-30' }, 'La date de transaction doit être une date valide au format AAAA-MM-JJ.'],
    [{ transaction_date: '2026-10-16' }, 'La date de transaction ne peut pas être dans le futur.'],
    [{ station: 42 }, 'La station doit être un texte.'],
    [{ station: 'S'.repeat(101) }, 'Le nom de la station ne doit pas dépasser 100 caractères.'],
  ])('refuses %j with a 400 and touches nothing', async (override, message) => {
    await expect(fuelModel.create({ ...VALID_INPUT, ...override })).rejects.toMatchObject({ status: 400, message });
    expect(db.fake.queries).toHaveLength(0);
  });

  it('accepts exactly 1000 litres and a mileage of 0', async () => {
    // Premier plein du véhicule : aucun relevé précédent (règle prioritaire sur happyPath).
    db.fake.when(PREVIOUS, [], { once: true });
    happyPath();

    await expect(fuelModel.create({ ...VALID_INPUT, quantity_liters: 1000, mileage: 0 })).resolves.toBeTruthy();
    expect(db.fake.find(INSERT)[0].bindings).toEqual(expect.arrayContaining([1000, 0]));
  });

  it("uses today's date in Douala, not UTC", async () => {
    freezeTime('2026-10-15T23:30:00Z'); // 16/10 à 00 h 30 à Douala
    happyPath();

    await expect(fuelModel.create({ ...VALID_INPUT, transaction_date: '2026-10-16' })).resolves.toBeTruthy();
  });

  it('accepts numeric strings and Date objects, as sent by forms and Joi', async () => {
    happyPath();

    await fuelModel.create({
      ...VALID_INPUT,
      quantity_liters: '120.5',
      amount: '99600',
      mileage: '152300',
      vehicle_id: '7',
      transaction_date: new Date('2026-10-12T00:00:00Z'),
    });

    expect(db.fake.find(INSERT)[0].bindings).toEqual(expect.arrayContaining([120.5, 99600, 152300, 7, '2026-10-12']));
  });

  it('returns 404 when the vehicle does not exist or was deleted', async () => {
    await expect(fuelModel.create(VALID_INPUT)).rejects.toMatchObject({ status: 404, message: "Le véhicule #7 n'existe pas." });
    expect(db.fake.find(INSERT)).toHaveLength(0);
    expect(db.fake.sql()).toContain('ROLLBACK');
  });

  it('refuses (409) a mileage below the previous reading', async () => {
    db.fake.when(LOCK_VEHICLE, [VEHICLE]).when(PREVIOUS, [{ id: 30, mileage: 152800, transaction_date: '2026-10-05' }]);

    await expect(fuelModel.create(VALID_INPUT)).rejects.toMatchObject({
      status: 409,
      message:
        `Kilométrage incohérent : 152${NNBSP}300 km est inférieur au relevé du 05/10/2026 (152${NNBSP}800 km). ` +
        "Le compteur d'un véhicule ne peut pas reculer.",
    });
    expect(db.fake.find(INSERT)).toHaveLength(0);
  });

  it('refuses (409) a back-dated refuel above a later reading', async () => {
    db.fake
      .when(LOCK_VEHICLE, [VEHICLE])
      .when(PREVIOUS, [{ id: 29, mileage: 151000, transaction_date: '2026-10-01' }])
      .when(NEXT, [{ id: 30, mileage: 152000, transaction_date: '2026-10-14' }]);

    await expect(fuelModel.create(VALID_INPUT)).rejects.toMatchObject({
      status: 409,
      message:
        `Kilométrage incohérent : 152${NNBSP}300 km dépasse le relevé du 14/10/2026 (152${NNBSP}000 km), pourtant postérieur. ` +
        'Vérifiez la date ou le kilométrage.',
    });
  });

  it('records a back-dated refuel that fits between its neighbours', async () => {
    happyPath().when(NEXT, [{ id: 32, mileage: 152900, transaction_date: '2026-10-14' }]);

    await expect(fuelModel.create(VALID_INPUT)).resolves.toBeTruthy();
  });

  it('locks the vehicle, checks only active readings of that vehicle, then inserts cleaned data', async () => {
    happyPath();

    const transaction = await fuelModel.create({ ...VALID_INPUT, id: 999, deleted_at: '2020-01-01', created_by: 2 });

    const sql = db.fake.sql();
    expect(sql[0]).toBe('BEGIN;');
    expect(sql.at(-1)).toBe('COMMIT;');
    expect(sql.findIndex((q) => LOCK_VEHICLE.test(q))).toBeLessThan(sql.findIndex((q) => PREVIOUS.test(q)));

    const previous = db.fake.find(PREVIOUS)[0];
    expect(previous.sql).toMatch(/where "vehicle_id" = \$1 and "deleted_at" is null and "transaction_date" < \$2/);
    expect(previous.bindings.slice(0, 2)).toEqual([7, '2026-10-12']);

    const insert = db.fake.find(INSERT)[0];
    expect(insert.sql).toBe(
      'insert into "fuel_transactions" ("amount", "created_by", "mileage", "quantity_liters", "station", "transaction_date", "vehicle_id") ' +
        'values ($1, $2, $3, $4, $5, $6, $7) returning "id"'
    );
    expect(insert.bindings).toEqual([99600, 2, 152300, 120, 'Total Bonabéri', '2026-10-12', 7]);

    expect(transaction).toEqual({ ...TRANSACTION, vehicle: { ...TRANSACTION.vehicle, mileage: 152300, driver: null } });
  });

  it("advances the vehicle's odometer, never backwards", async () => {
    happyPath();

    await fuelModel.create(VALID_INPUT);

    const update = db.fake.find(UPDATE_VEHICLE)[0];
    expect(update.sql).toBe(
      'update "vehicles" set "mileage" = $1 where "id" = $2 and "deleted_at" is null and ("mileage" is null or "mileage" < $3)'
    );
    expect(update.bindings).toEqual([152300, 7, 152300]);
  });

  it('stores an empty station as null', async () => {
    happyPath();

    await fuelModel.create({ ...VALID_INPUT, station: '   ' });

    expect(db.fake.find(INSERT)[0].bindings).toContain(null);
  });
});

// ---------------------------------------------------------------------------
// update
// ---------------------------------------------------------------------------

describe('update', () => {
  beforeEach(() => freezeTime('2026-10-15T10:00:00Z'));

  const CURRENT_ROW = Object.freeze({
    id: 31,
    vehicle_id: 7,
    quantity_liters: '120.00',
    amount: '99600.00',
    mileage: 152300,
    station: 'Total Bonabéri',
    transaction_date: '2026-10-12',
    deleted_at: null,
  });

  it('returns null for a missing or deleted transaction, without writing', async () => {
    expect(await fuelModel.update(99, { amount: 5000 })).toBeNull();
    expect(db.fake.find(UPDATE_FUEL)).toHaveLength(0);
  });

  it('checks existence (404) before the values (400)', async () => {
    await expect(fuelModel.update(99, { amount: -1 })).resolves.toBeNull();
  });

  it('refuses an invalid partial value (400)', async () => {
    db.fake.when(CURRENT, [CURRENT_ROW]);

    await expect(fuelModel.update(31, { quantity_liters: 1200 })).rejects.toMatchObject({ status: 400 });
    expect(db.fake.find(UPDATE_FUEL)).toHaveLength(0);
  });

  it('writes nothing when no value changes', async () => {
    db.fake.when(CURRENT, [CURRENT_ROW]).when(ENRICHED_ROWS, [ROW]);

    const result = await fuelModel.update(31, { amount: '99600', station: ' Total Bonabéri ', mileage: 152300 });

    expect(result).toMatchObject({ id: 31 });
    expect(db.fake.find(UPDATE_FUEL)).toHaveLength(0);
  });

  it('updates a station without re-checking the odometer', async () => {
    db.fake.when(CURRENT, [CURRENT_ROW]).when(ENRICHED_ROWS, [ROW]);

    await fuelModel.update(31, { station: 'Tradex Bassa' });

    expect(db.fake.find(LOCK_VEHICLE)).toHaveLength(0);
    expect(db.fake.find(PREVIOUS)).toHaveLength(0);
    const update = db.fake.find(UPDATE_FUEL)[0];
    expect(update.sql).toBe('update "fuel_transactions" set "station" = $1 where "id" = $2 and "deleted_at" is null');
    expect(update.bindings).toEqual(['Tradex Bassa', 31]);
  });

  it('re-checks the odometer against the other readings, excluding itself', async () => {
    db.fake
      .when(CURRENT, [CURRENT_ROW])
      .when(LOCK_VEHICLE, [VEHICLE])
      .when(PREVIOUS, [{ id: 30, mileage: 152500, transaction_date: '2026-10-05' }]);

    await expect(fuelModel.update(31, { transaction_date: '2026-10-10' })).rejects.toMatchObject({ status: 409 });

    const previous = db.fake.find(PREVIOUS)[0];
    expect(previous.sql).toMatch(/and not "id" = \$\d+/);
    expect(previous.bindings).toEqual(expect.arrayContaining([7, 31, '2026-10-10']));
    expect(db.fake.find(UPDATE_FUEL)).toHaveLength(0);
  });

  it('moves a transaction to another vehicle, which must exist (404)', async () => {
    db.fake.when(CURRENT, [CURRENT_ROW]);

    await expect(fuelModel.update(31, { vehicle_id: 8 })).rejects.toMatchObject({ status: 404, message: "Le véhicule #8 n'existe pas." });
  });

  it('saves a new mileage and advances the odometer of the vehicle', async () => {
    db.fake.when(CURRENT, [CURRENT_ROW]).when(LOCK_VEHICLE, [VEHICLE]).when(ENRICHED_ROWS, [ROW]);

    await fuelModel.update(31, { mileage: 152400 });

    expect(db.fake.find(CURRENT)[0].sql).toMatch(/for update$/);
    expect(db.fake.find(UPDATE_FUEL)[0].bindings).toEqual([152400, 31]);
    expect(db.fake.find(UPDATE_VEHICLE)[0].bindings).toEqual([152400, 7, 152400]);
  });
});

// ---------------------------------------------------------------------------
// remove
// ---------------------------------------------------------------------------

describe('remove', () => {
  it('soft-deletes the transaction and returns it', async () => {
    db.fake.when(UPDATE_FUEL, [{ ...CURRENT_ROW_FOR_REMOVE, deleted_at: '2026-10-15T10:00:00.000Z' }]);

    const deleted = await fuelModel.remove(31);

    expect(deleted).toEqual({
      id: 31,
      vehicle_id: 7,
      quantity_liters: 120,
      amount: 99600,
      mileage: 152300,
      station: 'Total Bonabéri',
      transaction_date: '2026-10-12',
      created_by: 2,
      created_at: '2026-10-12T09:00:00.000Z',
      updated_at: '2026-10-12T09:00:00.000Z',
      deleted_at: '2026-10-15T10:00:00.000Z',
    });
    const update = db.fake.find(UPDATE_FUEL)[0];
    expect(update.sql).toBe(
      'update "fuel_transactions" set "deleted_at" = CURRENT_TIMESTAMP where "id" = $1 and "deleted_at" is null returning *'
    );
    expect(db.fake.sql().some((sql) => /^delete/.test(sql))).toBe(false);
  });

  it('returns null for a missing or already deleted transaction', async () => {
    expect(await fuelModel.remove(99)).toBeNull();
  });
});

const CURRENT_ROW_FOR_REMOVE = Object.freeze({
  id: 31,
  vehicle_id: 7,
  quantity_liters: '120.00',
  amount: '99600.00',
  mileage: 152300,
  station: 'Total Bonabéri',
  transaction_date: '2026-10-12',
  created_by: 2,
  created_at: '2026-10-12T09:00:00.000Z',
  updated_at: '2026-10-12T09:00:00.000Z',
});

// ---------------------------------------------------------------------------
// getLastMileage
// ---------------------------------------------------------------------------

describe('getLastMileage', () => {
  it('returns the latest active reading of the vehicle', async () => {
    db.fake.when(LAST, [{ id: 31, mileage: 152300, transaction_date: '2026-10-12' }]);

    expect(await fuelModel.getLastMileage(7)).toBe(152300);
    const { sql, bindings } = db.fake.find(LAST)[0];
    expect(sql).toMatch(/where "vehicle_id" = \$1 and "deleted_at" is null order by "transaction_date" desc, "mileage" desc, "id" desc/);
    expect(bindings[0]).toBe(7);
  });

  it('can stop at a given day', async () => {
    await fuelModel.getLastMileage(7, { asOf: '2026-10-01' });

    const { sql, bindings } = db.fake.find(LAST)[0];
    expect(sql).toMatch(/"transaction_date" <= \$2/);
    expect(bindings.slice(0, 2)).toEqual([7, '2026-10-01']);
  });

  it('returns null without any reading', async () => {
    expect(await fuelModel.getLastMileage(7)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// getStats
// ---------------------------------------------------------------------------

describe('getStats', () => {
  it('returns weighted averages, rounded, as numbers', async () => {
    db.fake.when(STATS, [
      {
        count: 4,
        total_liters: '480.50',
        total_amount: '398815.00',
        total_distance_km: '1500',
        cost_per_liter_avg: '830.0000000000000000',
        cost_per_km_avg: '199.4075000000000000',
        consumption_l_per_100km_avg: '24.0250000000000000',
        anomalies_count: 1,
      },
    ]);

    expect(await fuelModel.getStats()).toEqual({
      count: 4,
      total_liters: 480.5,
      total_amount: 398815,
      total_distance_km: 1500,
      cost_per_liter_avg: 830,
      cost_per_km_avg: 199.41,
      consumption_l_per_100km_avg: 24.03,
      anomalies_count: 1,
    });
  });

  it('uses weighted sums, never an average of ratios', async () => {
    await fuelModel.getStats();

    const { sql } = lastQuery(STATS);
    expect(sql).toMatch(/sum\(t\.amount\) \/ NULLIF\(sum\(t\.quantity_liters\), 0\) AS cost_per_liter_avg/);
    expect(sql).toMatch(
      /sum\(t\.quantity_liters\) FILTER \(WHERE t\.distance_km > 0\) \* 100 \/ NULLIF\(sum\(t\.distance_km\) FILTER \(WHERE t\.distance_km > 0\), 0\)/
    );
    expect(sql).not.toMatch(/avg\(/);
  });

  it('returns zeros and empty averages without data', async () => {
    db.fake.when(STATS, [
      {
        count: 0,
        total_liters: '0',
        total_amount: '0',
        total_distance_km: '0',
        cost_per_liter_avg: null,
        cost_per_km_avg: null,
        consumption_l_per_100km_avg: null,
        anomalies_count: 0,
      },
    ]);

    expect(await fuelModel.getStats()).toEqual({
      count: 0,
      total_liters: 0,
      total_amount: 0,
      total_distance_km: 0,
      cost_per_liter_avg: null,
      cost_per_km_avg: null,
      consumption_l_per_100km_avg: null,
      anomalies_count: 0,
    });
  });

  it('applies the same filters as the list', async () => {
    await fuelModel.getStats({ vehicle_id: 7, date_from: '2026-10-01' });

    const { sql, bindings } = lastQuery(STATS);
    expect(sql).toMatch(/"t"\."vehicle_id" = \$\d+ and "t"\."transaction_date" >= \$\d+/);
    expect(bindings).toEqual(expect.arrayContaining([7, '2026-10-01']));
  });
});

// ---------------------------------------------------------------------------
// getStatsByVehicle
// ---------------------------------------------------------------------------

describe('getStatsByVehicle', () => {
  beforeEach(() => freezeTime('2026-10-15T10:00:00Z'));

  const STATS_ROW = {
    count: 2,
    total_liters: '240',
    total_amount: '199200',
    total_distance_km: '800',
    cost_per_liter_avg: '830',
    cost_per_km_avg: '249',
    consumption_l_per_100km_avg: '30',
    anomalies_count: 0,
  };

  it('returns null for a missing or deleted vehicle', async () => {
    expect(await fuelModel.getStatsByVehicle(99)).toBeNull();
    expect(db.fake.find(STATS)).toHaveLength(0);
  });

  it('returns the KPIs, the last reading and a continuous 12-month series', async () => {
    db.fake
      .when(ACTIVE_VEHICLE, [{ id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR', brand: 'Mercedes', model: 'Actros', mileage: 152300 }])
      .when(MONTHLY, [
        {
          month: '2026-08',
          count: 1,
          total_liters: '100',
          total_amount: '83000',
          total_distance_km: '0',
          cost_per_liter_avg: '830',
          cost_per_km_avg: null,
          consumption_l_per_100km_avg: null,
        },
        {
          month: '2026-10',
          count: 1,
          total_liters: '140',
          total_amount: '116200',
          total_distance_km: '800',
          cost_per_liter_avg: '830',
          cost_per_km_avg: '145.25',
          consumption_l_per_100km_avg: '17.5',
        },
      ])
      .when(STATS, [STATS_ROW])
      .when(LAST, [{ id: 31, mileage: 152300, transaction_date: '2026-10-12' }]);

    const result = await fuelModel.getStatsByVehicle(7);

    expect(result).toMatchObject({
      vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR', brand: 'Mercedes', model: 'Actros', mileage: 152300 },
      count: 2,
      total_liters: 240,
      cost_per_km_avg: 249,
      last_mileage: 152300,
      last_transaction_date: '2026-10-12',
    });
    expect(result.monthly).toHaveLength(12);
    expect(result.monthly[0]).toEqual({
      month: '2025-11',
      count: 0,
      total_liters: 0,
      total_amount: 0,
      total_distance_km: 0,
      cost_per_liter_avg: null,
      cost_per_km_avg: null,
      consumption_l_per_100km_avg: null,
      anomalies_count: 0,
    });
    expect(result.monthly[9]).toMatchObject({ month: '2026-08', count: 1, total_liters: 100, cost_per_km_avg: null });
    expect(result.monthly[11]).toMatchObject({ month: '2026-10', consumption_l_per_100km_avg: 17.5 });

    const monthly = db.fake.find(MONTHLY)[0];
    expect(monthly.bindings).toEqual(expect.arrayContaining([7, '2025-11-01']));
  });

  it('reports no last reading for a vehicle without fuel', async () => {
    db.fake.when(ACTIVE_VEHICLE, [{ id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR', brand: null, model: null, mileage: null }]).when(STATS, [
      { ...STATS_ROW, count: 0, total_liters: '0', total_amount: '0', total_distance_km: '0' },
    ]);

    const result = await fuelModel.getStatsByVehicle(7);

    expect(result).toMatchObject({ last_mileage: null, last_transaction_date: null });
  });
});

// ---------------------------------------------------------------------------
// detectAnomalies
// ---------------------------------------------------------------------------

describe('detectAnomalies', () => {
  it('lists the suspicious transactions of the fleet, paginated', async () => {
    const suspicious = { ...ROW, consumption_l_per_100km: '68.4', reference_consumption: '29.7', high_consumption: true };
    db.fake.when(ENRICHED_COUNT, [{ count: '1' }]).when(ENRICHED_ROWS, [suspicious]);

    const result = await fuelModel.detectAnomalies();

    expect(result.pagination).toEqual({ page: 1, limit: 10, total: 1, totalPages: 1 });
    expect(result.data[0].anomalies).toEqual([expect.objectContaining({ code: 'consommation_elevee', ratio: 2.3 })]);
    expect(lastQuery(ENRICHED_COUNT).sql).toMatch(/\("t"\."high_consumption" = \$\d+ or "t"\."high_price" = \$\d+\)/);
  });

  it('returns null for a missing vehicle', async () => {
    expect(await fuelModel.detectAnomalies(99)).toBeNull();
    expect(db.fake.find(ENRICHED_ROWS)).toHaveLength(0);
  });

  it('limits the list to one vehicle and to the requested period', async () => {
    db.fake.when(ACTIVE_VEHICLE, [{ id: 7 }]).when(ENRICHED_COUNT, [{ count: '0' }]);

    await fuelModel.detectAnomalies(7, { date_from: '2026-10-01', vehicle_id: 8 });

    const { sql, bindings } = lastQuery(ENRICHED_COUNT);
    expect(sql).toMatch(/"t"\."vehicle_id" = \$\d+/);
    expect(bindings).toEqual(expect.arrayContaining([7, '2026-10-01']));
    expect(bindings).not.toContain(8);
  });
});

// ---------------------------------------------------------------------------
// getStations
// ---------------------------------------------------------------------------

describe('getStations', () => {
  const STATIONS = /^select mode\(\) WITHIN GROUP/;

  it('lists the active stations, most used first, under their usual spelling', async () => {
    db.fake.when(STATIONS, [
      { name: 'Total Bonabéri', count: '12' },
      { name: 'Tradex Bassa', count: 3 },
    ]);

    expect(await fuelModel.getStations()).toEqual([
      { name: 'Total Bonabéri', count: 12 },
      { name: 'Tradex Bassa', count: 3 },
    ]);
    const { sql, bindings } = db.fake.find(STATIONS)[0];
    // Mêmes stations sans tenir compte de la casse, comme le filtre de la liste.
    expect(sql).toMatch(/where "deleted_at" is null and "station" is not null group by lower\(station\)/);
    expect(sql).toMatch(/order by "count" desc, "name" asc limit \$\d+$/);
    expect(bindings.at(-1)).toBe(200);
  });
});

// ---------------------------------------------------------------------------
// exportRows
// ---------------------------------------------------------------------------

describe('exportRows', () => {
  it('returns every filtered transaction, without pagination, newest first', async () => {
    db.fake.when(ENRICHED_COUNT, [{ count: '1' }]).when(ENRICHED_ROWS, [ROW]);

    const rows = await fuelModel.exportRows({ vehicle_id: 7, page: 3, limit: 10 });

    expect(rows).toEqual([TRANSACTION]);
    const { sql, bindings } = lastQuery(ENRICHED_ROWS);
    expect(sql).toMatch(/order by t\.transaction_date DESC, t\.mileage DESC, t\.id DESC$/);
    expect(sql).not.toMatch(/limit|offset/);
    expect(bindings).toContain(7);
  });

  it('can keep only the suspicious transactions', async () => {
    db.fake.when(ENRICHED_COUNT, [{ count: '0' }]);

    await fuelModel.exportRows({}, { suspiciousOnly: true });

    expect(lastQuery(ENRICHED_COUNT).sql).toMatch(/\("t"\."high_consumption" = \$\d+ or "t"\."high_price" = \$\d+\)/);
  });

  it('refuses (400) beyond 10 000 rows, before reading them', async () => {
    db.fake.when(ENRICHED_COUNT, [{ count: '12345' }]);

    await expect(fuelModel.exportRows({})).rejects.toMatchObject({
      status: 400,
      message: `Trop de transactions à exporter (12${NNBSP}345) : affinez les filtres (période, véhicule) pour en exporter 10${NNBSP}000 au plus.`,
    });
    expect(db.fake.find(ENRICHED_ROWS)).toHaveLength(0);
  });
});
