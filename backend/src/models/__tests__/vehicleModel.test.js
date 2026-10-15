jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const { pgError } = require('../../../test/fakeDb');
const vehicleModel = require('../vehicleModel');

const VEHICLE = Object.freeze({
  id: 7,
  plate_number: 'TRSRLT0018',
  type: 'TRACTEUR',
  status: 'disponible',
  driver_id: null,
  brand: 'Mercedes',
  model: 'Actros',
  year: 2019,
  mileage: 250000,
  deleted_at: null,
});
const DRIVER = Object.freeze({ id: 12, first_name: 'Jean', last_name: 'Mbarga', phone: '+237699001122' });

// Requêtes reconnues par leur SQL compilé (vrai dialecte PostgreSQL de Knex).
const SELECT_VEHICLE = /^select \* from "vehicles" where "id" = \$1 and "deleted_at" is null/;
const SELECT_DRIVER = /^select \* from "drivers" where "id" = \$1/;
const UPDATE_VEHICLE = /^update "vehicles"/;
const INSERT_VEHICLE = /^insert into "vehicles"/;
// Décompte d'une pagination (la requête de données contient aussi des sous-comptages).
const COUNT = /^select count\(\*\)/;

afterEach(() => {
  db.fake.reset();
});

describe('findAll', () => {
  const ROW = {
    ...VEHICLE,
    driver_id: 12,
    driver_first_name: 'Jean',
    driver_last_name: 'Mbarga',
    driver_phone: '+237699001122',
    missions_count: 3,
    last_mission_at: '2026-10-01T08:00:00.000Z',
    has_movements: true,
    has_fuel_transactions: false,
  };

  it('returns a page of active vehicles with their driver and counters', async () => {
    db.fake.when(COUNT, [{ count: '1' }]).when(/^select "v"\.\*/, [ROW]);

    const result = await vehicleModel.findAll();

    expect(result.pagination).toEqual({ page: 1, limit: 10, total: 1, totalPages: 1 });
    expect(result.data).toEqual([
      expect.objectContaining({
        id: 7,
        plate_number: 'TRSRLT0018',
        missions_count: 3,
        has_movements: true,
        has_fuel_transactions: false,
        driver: { id: 12, first_name: 'Jean', last_name: 'Mbarga', full_name: 'Jean Mbarga', phone: '+237699001122' },
      }),
    ]);
    expect(result.data[0]).not.toHaveProperty('driver_first_name');
    const [count, data] = db.fake.queries;
    expect(count.sql).toMatch(/"v"\."deleted_at" is null/);
    expect(data.sql).toMatch(/"v"\."deleted_at" is null/);
    // Tri stable : des véhicules importés ensemble partagent created_at.
    expect(data.sql).toMatch(/order by v\.created_at DESC NULLS LAST, v\.id DESC limit \$\d+$/);
  });

  it('ignores deleted fuel transactions in has_fuel_transactions', async () => {
    db.fake.when(COUNT, [{ count: '0' }]);

    await vehicleModel.findAll();

    expect(db.fake.find(/^select "v"\.\*/)[0].sql).toMatch(
      /EXISTS \(SELECT 1 FROM fuel_transactions f WHERE f\.vehicle_id = v\.id AND f\.deleted_at IS NULL\) AS has_fuel_transactions/
    );
  });

  it('keeps the full phone number of the driver, never truncated', async () => {
    const phone = '+2376990011223344';
    db.fake.when(COUNT, [{ count: '1' }]).when(/^select "v"\.\*/, [{ ...ROW, driver_phone: phone }]);

    const { data } = await vehicleModel.findAll();

    expect(data[0].driver.phone).toBe(phone);
  });

  it('returns driver null when no driver is assigned', async () => {
    db.fake
      .when(COUNT, [{ count: '1' }])
      .when(/^select "v"\.\*/, [{ ...ROW, driver_id: null, driver_first_name: null, driver_last_name: null, driver_phone: null }]);

    const { data } = await vehicleModel.findAll();

    expect(data[0].driver).toBeNull();
  });

  it('applies the type, status and driver filters', async () => {
    db.fake.when(COUNT, [{ count: '0' }]);

    await vehicleModel.findAll({ type: 'CAMION', status: 'maintenance', driver_id: 12 });

    const [count] = db.fake.queries;
    expect(count.sql).toMatch(/"v"\."type" = \$1 and "v"\."status" = \$2 and "v"\."driver_id" = \$3/);
    expect(count.bindings).toEqual(['CAMION', 'maintenance', 12, 1]);
  });

  it('filters vehicles with or without a driver', async () => {
    db.fake.when(COUNT, [{ count: '0' }]);

    await vehicleModel.findAll({ has_driver: true });
    await vehicleModel.findAll({ has_driver: false });

    const counts = db.fake.find(COUNT);
    expect(counts[0].sql).toMatch(/"v"\."driver_id" is not null/);
    expect(counts[1].sql).toMatch(/"v"\."driver_id" is null/);
  });

  it('searches the plate (spaces and dashes ignored), brand, model and driver name', async () => {
    db.fake.when(COUNT, [{ count: '0' }]);

    await vehicleModel.findAll({ search: 'lt-00' });

    const [count] = db.fake.queries;
    expect(count.sql).toMatch(/"v"\."plate_number" ilike \$1 or "v"\."brand" ilike \$2 or "v"\."model" ilike \$3/);
    expect(count.sql).toMatch(/concat_ws\(' ', d\.first_name, d\.last_name\) ILIKE \$4/);
    expect(count.bindings).toEqual(['%LT00%', '%lt-00%', '%lt-00%', '%lt-00%', 1]);
  });

  it('does not turn a search made of dashes or spaces into a match-all plate filter', async () => {
    db.fake.when(COUNT, [{ count: '0' }]);

    await vehicleModel.findAll({ search: ' - ' });

    const [count] = db.fake.queries;
    expect(count.sql).not.toMatch(/"v"\."plate_number" ilike/);
    expect(count.sql).toMatch(/\("v"\."brand" ilike \$1 or "v"\."model" ilike \$2/);
    expect(count.bindings.slice(0, 3)).toEqual(['%-%', '%-%', '%-%']);
  });

  it('escapes LIKE wildcards in the search', async () => {
    db.fake.when(COUNT, [{ count: '0' }]);

    await vehicleModel.findAll({ search: '50%_' });

    expect(db.fake.queries[0].bindings[1]).toBe('%50\\%\\_%');
  });

  it('paginates, caps the page size at 100 and computes the page count', async () => {
    db.fake.when(COUNT, [{ count: '45' }]);

    const page = await vehicleModel.findAll({ page: '3', limit: '20' });
    const capped = await vehicleModel.findAll({ limit: 500 });

    expect(page.pagination).toEqual({ page: 3, limit: 20, total: 45, totalPages: 3 });
    expect(db.fake.find(/^select "v"\.\*/)[0].bindings.slice(-2)).toEqual([20, 40]);
    expect(capped.pagination.limit).toBe(100);
  });

  it('returns no page when there is no vehicle', async () => {
    db.fake.when(COUNT, [{ count: '0' }]);

    const result = await vehicleModel.findAll();

    expect(result).toEqual({ data: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } });
  });
});

describe('findById', () => {
  it('returns the vehicle with its driver, counters and latest missions', async () => {
    db.fake
      .when(/^select "v"\.\*/, [
        {
          ...VEHICLE,
          driver_id: 12,
          driver_first_name: 'Jean',
          driver_last_name: 'Mbarga',
          driver_phone: '+237699001122',
          driver_permit_number: 'CM-PL-000012',
          driver_permit_category: 'E',
          driver_permit_expiry: '2027-05-01',
          missions_count: 1,
          last_mission_at: '2026-10-01T08:00:00.000Z',
          has_movements: true,
          has_fuel_transactions: false,
        },
      ])
      .when(/^select "m"\."id"/, [
        {
          id: 40,
          movement_type: 'IN',
          movement_datetime: '2026-10-01T08:00:00.000Z',
          cancelled_at: null,
          cancel_reason: null,
          container_id: 5,
          container_number: 'MSCU1234567',
          container_type: '40HC',
          container_state: 'PLEIN',
          booking_id: 3,
          booking_number: 'ZU1400003',
          booking_deleted_at: null,
          client_id: 9,
          client_name: 'Transit Sarl',
          driver_id: 12,
          driver_first_name: 'Jean',
          driver_last_name: 'Mbarga',
          recorded_by_name: 'Awa Ndiaye',
        },
      ]);

    const vehicle = await vehicleModel.findById(7);

    expect(vehicle).toEqual(
      expect.objectContaining({
        id: 7,
        missions_count: 1,
        driver: {
          id: 12,
          first_name: 'Jean',
          last_name: 'Mbarga',
          full_name: 'Jean Mbarga',
          phone: '+237699001122',
          permit_number: 'CM-PL-000012',
          permit_category: 'E',
          permit_expiry: '2027-05-01',
        },
      })
    );
    expect(vehicle.recent_missions).toEqual([
      {
        id: 40,
        movement_type: 'IN',
        movement_datetime: '2026-10-01T08:00:00.000Z',
        is_cancelled: false,
        cancelled_at: null,
        cancel_reason: null,
        container: { id: 5, container_number: 'MSCU1234567', type: '40HC', state: 'PLEIN' },
        booking: { id: 3, booking_number: 'ZU1400003', is_deleted: false },
        client: { id: 9, name: 'Transit Sarl' },
        driver: { id: 12, full_name: 'Jean Mbarga' },
        recorded_by: 'Awa Ndiaye',
      },
    ]);
    const missions = db.fake.find(/^select "m"\."id"/)[0];
    expect(missions.sql).toMatch(/limit \$\d+$/);
    expect(missions.bindings.slice(-1)).toEqual([5]);
  });

  it('returns null for a missing or deleted vehicle', async () => {
    await expect(vehicleModel.findById(99)).resolves.toBeNull();

    expect(db.fake.find(/^select "v"\.\*/)[0].sql).toMatch(/"v"\."id" = \$1 and "v"\."deleted_at" is null/);
  });
});

describe('findByPlateNumber', () => {
  it('normalizes the plate and only looks at active vehicles', async () => {
    db.fake.when(/from "vehicles"/, [VEHICLE]);

    const result = await vehicleModel.findByPlateNumber(' trsr lt-0018 ');

    expect(result).toEqual(VEHICLE);
    const [query] = db.fake.queries;
    expect(query.sql).toBe('select * from "vehicles" where "plate_number" = $1 and "deleted_at" is null limit $2');
    expect(query.bindings[0]).toBe('TRSRLT0018');
  });

  it('returns undefined when no active vehicle has this plate number', async () => {
    await expect(vehicleModel.findByPlateNumber('XX0000XX')).resolves.toBeUndefined();
  });
});

describe('findByPlateNumbers', () => {
  it('fetches all the given active plates in one query', async () => {
    db.fake.when(/from "vehicles"/, [VEHICLE]);

    const result = await vehicleModel.findByPlateNumbers(['TRSRLT0018', 'CMSRLT0001']);

    expect(result).toEqual([VEHICLE]);
    const [query] = db.fake.queries;
    expect(query.sql).toBe('select * from "vehicles" where "plate_number" in ($1, $2) and "deleted_at" is null');
  });

  it('does not query the database for an empty list', async () => {
    await expect(vehicleModel.findByPlateNumbers([])).resolves.toEqual([]);
    expect(db.fake.queries).toHaveLength(0);
  });
});

describe('create', () => {
  it('normalizes the plate, applies the default status and inserts the vehicle', async () => {
    db.fake.when(INSERT_VEHICLE, [VEHICLE]);

    const vehicle = await vehicleModel.create({ plate_number: 'trsr lt-0018', type: 'TRACTEUR', brand: '  Mercedes ' });

    expect(vehicle.plate_number).toBe('TRSRLT0018');
    const insert = db.fake.find(INSERT_VEHICLE)[0];
    expect(insert.sql).toBe('insert into "vehicles" ("brand", "plate_number", "status", "type") values ($1, $2, $3, $4) returning *');
    expect(insert.bindings).toEqual(['Mercedes', 'TRSRLT0018', 'disponible', 'TRACTEUR']);
  });

  it('keeps only the editable fields', async () => {
    db.fake.when(INSERT_VEHICLE, [VEHICLE]);

    await vehicleModel.create({ plate_number: 'TRSRLT0018', type: 'CAMION', deleted_at: '2026-01-01', id: 1 });

    expect(db.fake.find(INSERT_VEHICLE)[0].sql).not.toMatch(/deleted_at|"id"/);
  });

  it('refuses a plate already used by an active vehicle (409)', async () => {
    db.fake.when(/where "plate_number" = \$1/, [{ id: 3, plate_number: 'TRSRLT0018' }]);

    await expect(vehicleModel.create({ plate_number: 'TRSRLT0018', type: 'TRACTEUR' })).rejects.toMatchObject({
      status: 409,
      message: 'L\'immatriculation « TRSRLT0018 » est déjà utilisée par un autre véhicule.',
    });
    expect(db.fake.find(INSERT_VEHICLE)).toHaveLength(0);
  });

  it.each([
    [{ plate_number: 'LT1', type: 'TRACTEUR' }, /Immatriculation invalide : « LT1 »/],
    [{ plate_number: 'LT/1234', type: 'TRACTEUR' }, /4 à 50 lettres et chiffres/],
    [{ plate_number: 'TRSRLT0018', type: 'MOTO' }, /Type de véhicule invalide : « MOTO »\. Valeurs acceptées : TRACTEUR, REMORQUE, CAMION\./],
    [{ plate_number: 'TRSRLT0018', type: 'CAMION', status: 'perdu' }, /Statut invalide : « perdu »\. Valeurs acceptées : disponible, en_mission, maintenance\./],
    [{ plate_number: 'TRSRLT0018', type: 'CAMION', year: 1949 }, /L\'année doit être comprise entre 1950 et \d{4}\./],
    [{ plate_number: 'TRSRLT0018', type: 'CAMION', year: 2019.5 }, /L\'année doit être comprise/],
    [{ plate_number: 'TRSRLT0018', type: 'CAMION', mileage: -1 }, /Le kilométrage doit être un nombre entier positif ou nul\./],
  ])('refuses invalid data before writing (400): %o', async (input, message) => {
    await expect(vehicleModel.create(input)).rejects.toMatchObject({ status: 400, message: expect.stringMatching(message) });
    expect(db.fake.find(INSERT_VEHICLE)).toHaveLength(0);
  });

  it('requires a plate and a type (400)', async () => {
    await expect(vehicleModel.create({ type: 'CAMION' })).rejects.toMatchObject({ status: 400, message: 'L\'immatriculation est obligatoire.' });
    await expect(vehicleModel.create({ plate_number: 'TRSRLT0018' })).rejects.toMatchObject({ status: 400, message: 'Le type de véhicule est obligatoire.' });
  });

  it('refuses an unknown driver (404)', async () => {
    await expect(vehicleModel.create({ plate_number: 'TRSRLT0018', type: 'TRACTEUR', driver_id: 12 })).rejects.toMatchObject({
      status: 404,
      message: 'Le chauffeur #12 n\'existe pas.',
    });
    expect(db.fake.find(INSERT_VEHICLE)).toHaveLength(0);
  });

  it('refuses a driver who already drives another active vehicle (409)', async () => {
    db.fake.when(SELECT_DRIVER, [DRIVER]).when(/where "driver_id" = \$1/, [{ id: 3, plate_number: 'CMSRLT0001' }]);

    await expect(vehicleModel.create({ plate_number: 'TRSRLT0018', type: 'TRACTEUR', driver_id: 12 })).rejects.toMatchObject({
      status: 409,
      message: 'Jean Mbarga conduit déjà le véhicule CMSRLT0001. Retirez-le de ce véhicule avant de l\'affecter ici.',
    });
    const busy = db.fake.find(/where "driver_id" = \$1/)[0];
    expect(busy.sql).toMatch(/"deleted_at" is null/);
  });

  it('creates a vehicle with a free driver', async () => {
    db.fake.when(SELECT_DRIVER, [DRIVER]).when(INSERT_VEHICLE, [{ ...VEHICLE, driver_id: 12 }]);

    const vehicle = await vehicleModel.create({ plate_number: 'TRSRLT0018', type: 'TRACTEUR', driver_id: 12 });

    expect(vehicle.driver_id).toBe(12);
  });

  it('turns a concurrent duplicate plate into a readable 409', async () => {
    db.fake.when(INSERT_VEHICLE, () => {
      throw pgError('23505', 'vehicles_plate_number_active_unique');
    });

    await expect(vehicleModel.create({ plate_number: 'TRSRLT0018', type: 'TRACTEUR' })).rejects.toMatchObject({
      status: 409,
      message: 'L\'immatriculation « TRSRLT0018 » est déjà utilisée par un autre véhicule.',
    });
  });

  it('turns a concurrent driver assignment into a readable 409', async () => {
    db.fake.when(SELECT_DRIVER, [DRIVER]).when(INSERT_VEHICLE, () => {
      throw pgError('23505', 'vehicles_driver_active_unique');
    });

    await expect(vehicleModel.create({ plate_number: 'TRSRLT0018', type: 'TRACTEUR', driver_id: 12 })).rejects.toMatchObject({
      status: 409,
      message: 'Ce chauffeur vient d\'être affecté à un autre véhicule. Actualisez la page puis réessayez.',
    });
  });

  it('lets other database errors through', async () => {
    db.fake.when(INSERT_VEHICLE, () => {
      throw pgError('08006');
    });

    await expect(vehicleModel.create({ plate_number: 'TRSRLT0018', type: 'TRACTEUR' })).rejects.toMatchObject({ code: '08006' });
  });

  it('runs in the transaction of the caller', async () => {
    db.fake.when(INSERT_VEHICLE, [VEHICLE]);

    await db.transaction((trx) => vehicleModel.create({ plate_number: 'TRSRLT0018', type: 'TRACTEUR' }, trx));

    expect(db.fake.sql()).toEqual(['BEGIN;', expect.stringMatching(/from "vehicles"/), expect.stringMatching(INSERT_VEHICLE), 'COMMIT;']);
  });
});

describe('update', () => {
  it('returns null for a missing or deleted vehicle, without writing', async () => {
    await expect(vehicleModel.update(99, { brand: 'Volvo' })).resolves.toBeNull();
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('updates only the given fields of an active vehicle', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]).when(UPDATE_VEHICLE, [{ ...VEHICLE, status: 'maintenance', mileage: 260000 }]);

    const vehicle = await vehicleModel.update(7, { status: 'maintenance', mileage: 260000 });

    expect(vehicle).toMatchObject({ status: 'maintenance', mileage: 260000 });
    const update = db.fake.find(UPDATE_VEHICLE)[0];
    expect(update.sql).toBe(
      'update "vehicles" set "status" = $1, "mileage" = $2 where "id" = $3 and "deleted_at" is null returning *'
    );
  });

  it('checks the uniqueness of a changed plate, excluding the vehicle itself', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]).when(/where "plate_number" = \$1/, [{ id: 3 }]);

    await expect(vehicleModel.update(7, { plate_number: 'cm srlt 0001' })).rejects.toMatchObject({
      status: 409,
      message: 'L\'immatriculation « CMSRLT0001 » est déjà utilisée par un autre véhicule.',
    });
    const lookup = db.fake.find(/where "plate_number" = \$1/)[0];
    expect(lookup.sql).toMatch(/not "id" = \$2/);
    expect(lookup.bindings.slice(0, 2)).toEqual(['CMSRLT0001', 7]);
  });

  it('does not look the plate up again when it is unchanged', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]).when(UPDATE_VEHICLE, [VEHICLE]);

    await vehicleModel.update(7, { plate_number: 'trsrlt-0018', brand: 'Mercedes-Benz' });

    expect(db.fake.find(/where "plate_number" = \$1/)).toHaveLength(0);
  });

  it('refuses invalid values (400)', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]);

    await expect(vehicleModel.update(7, { type: 'MOTO' })).rejects.toMatchObject({ status: 400 });
    await expect(vehicleModel.update(7, { status: null })).rejects.toMatchObject({ status: 400 });
    await expect(vehicleModel.update(7, { plate_number: 'AB' })).rejects.toMatchObject({ status: 400 });
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('refuses a driver change: it goes through the traced assignment (400)', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]);

    await expect(vehicleModel.update(7, { driver_id: 12 })).rejects.toMatchObject({
      status: 400,
      message: 'Pour changer de chauffeur, utilisez « Affecter un chauffeur » : chaque changement est tracé.',
    });
  });

  it('accepts the current driver unchanged and does not rewrite it', async () => {
    db.fake.when(SELECT_VEHICLE, [{ ...VEHICLE, driver_id: 12 }]).when(UPDATE_VEHICLE, [VEHICLE]);

    await vehicleModel.update(7, { driver_id: 12, brand: 'Volvo' });

    expect(db.fake.find(UPDATE_VEHICLE)[0].sql).not.toMatch(/driver_id/);
  });

  it('returns the vehicle unchanged when there is nothing to write', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]);

    await expect(vehicleModel.update(7, { deleted_at: null })).resolves.toEqual(VEHICLE);
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('empties optional text fields', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]).when(UPDATE_VEHICLE, [VEHICLE]);

    await vehicleModel.update(7, { brand: '   ', model: null });

    expect(db.fake.find(UPDATE_VEHICLE)[0].bindings.slice(0, 2)).toEqual([null, null]);
  });

  it('turns a concurrent duplicate plate into a readable 409', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]).when(UPDATE_VEHICLE, () => {
      throw pgError('23505', 'vehicles_plate_number_active_unique');
    });

    await expect(vehicleModel.update(7, { plate_number: 'CMSRLT0001' })).rejects.toMatchObject({ status: 409 });
  });
});

describe('remove', () => {
  const COUNTS = /^select \(SELECT count\(\*\)::int FROM container_movements/;

  it('returns null for a missing or deleted vehicle, without writing', async () => {
    await expect(vehicleModel.remove(99)).resolves.toBeNull();
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('refuses to delete a vehicle on a mission (409)', async () => {
    db.fake.when(SELECT_VEHICLE, [{ ...VEHICLE, status: 'en_mission' }]);

    await expect(vehicleModel.remove(7)).rejects.toMatchObject({
      status: 409,
      message: 'Ce véhicule est en mission : passez-le en « disponible » ou « maintenance » avant de le supprimer.',
    });
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('refuses to delete a vehicle with container movements (409)', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]).when(COUNTS, [{ movements: 3, fuel_transactions: 0 }]);

    await expect(vehicleModel.remove(7)).rejects.toMatchObject({
      status: 409,
      message: 'Impossible de supprimer ce véhicule : il figure dans 3 mouvement(s) de conteneur, dont l\'historique doit être conservé.',
    });
  });

  it('refuses to delete a vehicle with fuel transactions (409)', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]).when(COUNTS, [{ movements: 0, fuel_transactions: 2 }]);

    await expect(vehicleModel.remove(7)).rejects.toMatchObject({
      status: 409,
      message: 'Impossible de supprimer ce véhicule : il a 2 transaction(s) de carburant enregistrée(s).',
    });
    // Une transaction de carburant supprimée (logiquement) ne bloque plus la suppression.
    expect(db.fake.find(COUNTS)[0].sql).toMatch(
      /SELECT count\(\*\)::int FROM fuel_transactions WHERE vehicle_id = \$\d+ AND deleted_at IS NULL/
    );
  });

  it('soft-deletes the vehicle, frees its driver and locks the row first', async () => {
    const deleted = { ...VEHICLE, driver_id: null, deleted_at: '2026-10-14T10:00:00.000Z' };
    db.fake
      .when(SELECT_VEHICLE, [{ ...VEHICLE, driver_id: 12 }])
      .when(COUNTS, [{ movements: 0, fuel_transactions: 0 }])
      .when(UPDATE_VEHICLE, [deleted]);

    const result = await vehicleModel.remove(7);

    expect(result).toEqual({ ...deleted, previous_driver_id: 12 });
    expect(db.fake.find(SELECT_VEHICLE)[0].sql).toMatch(/for update$/);
    const update = db.fake.find(UPDATE_VEHICLE)[0];
    expect(update.sql).toBe(
      'update "vehicles" set "deleted_at" = CURRENT_TIMESTAMP, "driver_id" = $1 where "id" = $2 and "deleted_at" is null returning *'
    );
    expect(update.bindings).toEqual([null, 7]);
    expect(db.fake.sql().filter((sql) => /^delete/i.test(sql))).toHaveLength(0);
    expect(db.fake.sql()[0]).toBe('BEGIN;');
    expect(db.fake.sql().at(-1)).toBe('COMMIT;');
  });
});

describe('assignDriver', () => {
  it('returns null for a missing or deleted vehicle', async () => {
    await expect(vehicleModel.assignDriver(99, 12)).resolves.toBeNull();
    expect(db.fake.sql().at(-1)).toBe('COMMIT;');
  });

  it('refuses an unknown driver (404) and rolls back', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]);

    await expect(vehicleModel.assignDriver(7, 12)).rejects.toMatchObject({ status: 404, message: 'Le chauffeur #12 n\'existe pas.' });
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
    expect(db.fake.sql().at(-1)).toBe('ROLLBACK');
  });

  it('ignores a deleted driver (404): the lookup only sees active drivers', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]);

    await expect(vehicleModel.assignDriver(7, 12)).rejects.toMatchObject({ status: 404 });
    const lookup = db.fake.find(/^select \* from "drivers" where "id" = \$1/)[0];
    expect(lookup.sql).toContain('"deleted_at" is null');
  });

  it('refuses an inactive driver (409)', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]).when(SELECT_DRIVER, [{ ...DRIVER, status: 'inactif' }]);

    await expect(vehicleModel.assignDriver(7, 12)).rejects.toMatchObject({
      status: 409,
      message: 'Jean Mbarga est inactif : réactivez-le avant de lui affecter un véhicule.',
    });
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('refuses a driver already assigned to this vehicle (409)', async () => {
    db.fake.when(SELECT_VEHICLE, [{ ...VEHICLE, driver_id: 12 }]).when(SELECT_DRIVER, [DRIVER]);

    await expect(vehicleModel.assignDriver(7, 12)).rejects.toMatchObject({
      status: 409,
      message: 'Jean Mbarga est déjà affecté à ce véhicule.',
    });
  });

  it('refuses a driver who drives another active vehicle (409)', async () => {
    db.fake
      .when(SELECT_VEHICLE, [VEHICLE])
      .when(SELECT_DRIVER, [DRIVER])
      .when(/where "driver_id" = \$1/, [{ id: 3, plate_number: 'CMSRLT0001' }]);

    await expect(vehicleModel.assignDriver(7, 12)).rejects.toMatchObject({
      status: 409,
      message: 'Jean Mbarga conduit déjà le véhicule CMSRLT0001. Retirez-le de ce véhicule avant de l\'affecter ici.',
    });
    const busy = db.fake.find(/where "driver_id" = \$1/)[0];
    expect(busy.sql).toMatch(/not "id" = \$2/);
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('refuses to replace the driver of a vehicle on a mission (409)', async () => {
    db.fake.when(SELECT_VEHICLE, [{ ...VEHICLE, driver_id: 4, status: 'en_mission' }]);

    await expect(vehicleModel.assignDriver(7, 12)).rejects.toMatchObject({
      status: 409,
      message: 'Ce véhicule est en mission : son chauffeur ne peut pas être remplacé avant la fin de la mission.',
    });
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('assigns a driver to a vehicle on a mission that has none', async () => {
    db.fake
      .when(SELECT_VEHICLE, [{ ...VEHICLE, status: 'en_mission' }])
      .when(SELECT_DRIVER, [DRIVER])
      .when(UPDATE_VEHICLE, [{ ...VEHICLE, status: 'en_mission', driver_id: 12 }]);

    await expect(vehicleModel.assignDriver(7, 12)).resolves.toMatchObject({ driver_id: 12, previous_driver_id: null });
  });

  it('assigns the driver in a transaction, locking the vehicle and the driver', async () => {
    db.fake
      .when(SELECT_VEHICLE, [{ ...VEHICLE, driver_id: 4 }])
      .when(SELECT_DRIVER, [DRIVER])
      .when(UPDATE_VEHICLE, [{ ...VEHICLE, driver_id: 12 }]);

    const result = await vehicleModel.assignDriver(7, 12);

    expect(result).toEqual({
      ...VEHICLE,
      driver_id: 12,
      previous_driver_id: 4,
      driver: { id: 12, first_name: 'Jean', last_name: 'Mbarga', full_name: 'Jean Mbarga', phone: '+237699001122' },
    });
    expect(db.fake.find(SELECT_VEHICLE)[0].sql).toMatch(/for update$/);
    expect(db.fake.find(SELECT_DRIVER)[0].sql).toMatch(/for update$/);
    expect(db.fake.find(UPDATE_VEHICLE)[0].bindings).toEqual([12, 7]);
    expect(db.fake.sql()[0]).toBe('BEGIN;');
    expect(db.fake.sql().at(-1)).toBe('COMMIT;');
  });

  it('uses the transaction of the caller (audit entry in the same transaction)', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]).when(SELECT_DRIVER, [DRIVER]).when(UPDATE_VEHICLE, [{ ...VEHICLE, driver_id: 12 }]);

    await db.transaction((trx) => vehicleModel.assignDriver(7, 12, trx));

    expect(db.fake.sql().filter((sql) => sql === 'BEGIN;')).toHaveLength(1);
  });

  it('turns a concurrent assignment into a readable 409', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]).when(SELECT_DRIVER, [DRIVER]).when(UPDATE_VEHICLE, () => {
      throw pgError('23505', 'vehicles_driver_active_unique');
    });

    await expect(vehicleModel.assignDriver(7, 12)).rejects.toMatchObject({ status: 409 });
  });
});

describe('unassignDriver', () => {
  it('returns null for a missing or deleted vehicle', async () => {
    await expect(vehicleModel.unassignDriver(99)).resolves.toBeNull();
  });

  it('refuses when no driver is assigned (409)', async () => {
    db.fake.when(SELECT_VEHICLE, [VEHICLE]);

    await expect(vehicleModel.unassignDriver(7)).rejects.toMatchObject({
      status: 409,
      message: 'Aucun chauffeur n\'est affecté à ce véhicule.',
    });
  });

  it('refuses while the vehicle is on a mission (409)', async () => {
    db.fake.when(SELECT_VEHICLE, [{ ...VEHICLE, driver_id: 12, status: 'en_mission' }]);

    await expect(vehicleModel.unassignDriver(7)).rejects.toMatchObject({
      status: 409,
      message: 'Ce véhicule est en mission : son chauffeur ne peut pas être retiré avant la fin de la mission.',
    });
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('removes the driver in a transaction and returns who was removed', async () => {
    db.fake
      .when(SELECT_VEHICLE, [{ ...VEHICLE, driver_id: 12 }])
      .when(SELECT_DRIVER, [DRIVER])
      .when(UPDATE_VEHICLE, [VEHICLE]);

    const result = await vehicleModel.unassignDriver(7);

    expect(result).toEqual({
      ...VEHICLE,
      previous_driver_id: 12,
      previous_driver: { id: 12, first_name: 'Jean', last_name: 'Mbarga', full_name: 'Jean Mbarga', phone: '+237699001122' },
    });
    expect(db.fake.find(SELECT_VEHICLE)[0].sql).toMatch(/for update$/);
    expect(db.fake.find(UPDATE_VEHICLE)[0].bindings).toEqual([null, 7]);
    expect(db.fake.sql().at(-1)).toBe('COMMIT;');
  });
});

describe('getMissions', () => {
  it('returns null for a missing or deleted vehicle', async () => {
    await expect(vehicleModel.getMissions(99)).resolves.toBeNull();
  });

  it('returns a page of movements with container, booking, effective client and driver', async () => {
    db.fake
      .when(SELECT_VEHICLE, [VEHICLE])
      .when(COUNT, [{ count: '12' }])
      .when(/^select "m"\."id"/, [
        {
          id: 41,
          movement_type: 'IN',
          movement_datetime: '2026-10-02T08:00:00.000Z',
          cancelled_at: '2026-10-03T08:00:00.000Z',
          cancel_reason: 'Erreur de saisie',
          container_id: 6,
          container_number: 'MSCU7654321',
          container_type: '20FT',
          container_state: 'VIDE',
          booking_id: 4,
          booking_number: 'MX1400004',
          booking_deleted_at: '2026-10-04T08:00:00.000Z',
          client_id: null,
          client_name: null,
          driver_id: null,
          driver_first_name: null,
          driver_last_name: null,
          recorded_by_name: null,
        },
      ]);

    const result = await vehicleModel.getMissions(7, { page: 2, limit: 10 });

    expect(result.pagination).toEqual({ page: 2, limit: 10, total: 12, totalPages: 2 });
    expect(result.data[0]).toMatchObject({
      is_cancelled: true,
      cancel_reason: 'Erreur de saisie',
      booking: { id: 4, booking_number: 'MX1400004', is_deleted: true },
      client: null,
      driver: null,
      recorded_by: null,
    });
    const data = db.fake.find(/^select "m"\."id"/)[0];
    expect(data.sql).toMatch(/inner join "containers" as "c" on "c"\."id" = "m"\."container_id"/);
    expect(data.sql).toMatch(/left join "clients" as "cl" on cl\.id = COALESCE\(c\.client_id, b\.client_id\)/);
    expect(data.sql).toMatch(/order by "m"\."movement_datetime" desc, "m"\."id" desc limit \$\d+ offset \$\d+$/);
    expect(data.bindings.slice(-2)).toEqual([10, 10]);
    // Jamais users.* (password_hash) : seulement le nom de l\'auteur.
    expect(data.sql).not.toMatch(/"u"\.\*/);
  });
});

describe('getStats', () => {
  it('returns zero-filled counters by type and status, driver coverage and the top 5', async () => {
    db.fake
      .when(/group by "type", "status"/, [
        { type: 'TRACTEUR', status: 'disponible', count: 17, with_driver: 10 },
        { type: 'TRACTEUR', status: 'en_mission', count: 2, with_driver: 2 },
        { type: 'CAMION', status: 'maintenance', count: 3, with_driver: 1 },
      ])
      .when(/group by "v"\."id"/, [
        { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR', status: 'disponible', missions_count: 9, last_mission_at: '2026-10-01T08:00:00.000Z' },
      ]);

    const stats = await vehicleModel.getStats();

    expect(stats).toEqual({
      total: 22,
      by_type: { TRACTEUR: 19, REMORQUE: 0, CAMION: 3 },
      by_status: { disponible: 17, en_mission: 2, maintenance: 3 },
      available: 17,
      in_mission: 2,
      in_maintenance: 3,
      with_driver: 13,
      without_driver: 9,
      top_vehicles: [
        { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR', status: 'disponible', missions_count: 9, last_mission_at: '2026-10-01T08:00:00.000Z' },
      ],
    });
    const [groups, top] = [db.fake.find(/group by "type", "status"/)[0], db.fake.find(/group by "v"\."id"/)[0]];
    expect(groups.sql).toMatch(/where "deleted_at" is null/);
    expect(top.sql).toMatch(/"v"\."deleted_at" is null and "m"\."cancelled_at" is null/);
    expect(top.sql).toMatch(/order by "missions_count" desc, "v"\."plate_number" asc limit \$1$/);
    expect(top.bindings).toEqual([5]);
  });

  it('returns zeros when there is no vehicle', async () => {
    const stats = await vehicleModel.getStats();

    expect(stats).toMatchObject({ total: 0, available: 0, with_driver: 0, without_driver: 0, top_vehicles: [] });
    expect(stats.by_type).toEqual({ TRACTEUR: 0, REMORQUE: 0, CAMION: 0 });
  });
});
