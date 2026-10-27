// Cycle de vie d'un conteneur (arrivée, sortie, retour, traitement, annulation), vérifié sur le SQL
// PostgreSQL réellement compilé par Knex : transactions, verrous, séquence des mouvements, statut.
jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const { pgError } = require('../../../test/fakeDb');
const lifecycle = require('../containerLifecycleModel');

afterEach(() => db.fake.reset());

// ─── Aides ────────────────────────────────────────────────────────────────────

const CONTAINER_LOCK = /^select \* from "containers" where "id" = \$1 limit \$2 for update$/;
const VEHICLE_LOCK = /^select \* from "vehicles" where "id" = \$1 and "deleted_at" is null limit \$2 for update$/;
const DRIVER_READ = /^select \* from "drivers" where "id" = \$1 and "deleted_at" is null limit \$2$/;
const LAST_SEQ = /^select max\("seq"\) as "last" from "container_movements"/;
const INSERT_MOVEMENT = /^insert into "container_movements"/;
const UPDATE_CONTAINER = /^update "containers" set/;
const INSERT_MISSION = /^insert into "vehicle_missions"/;
const UPDATE_VEHICLE = /^update "vehicles" set/;

const ON_YARD = { id: 5, type: '40FT', status: 'en_attente', is_processed: false, last_movement_type: 'IN', booking_id: 10 };
const OUT_NOT_TREATED = { ...ON_YARD, status: 'en_cours', last_movement_type: 'OUT' };
const TREATED = { ...ON_YARD, status: 'traite', is_processed: true, last_movement_type: 'OUT' };
const TRACTOR = { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'disponible', driver_id: 12 };
const DRIVER = { id: 12, first_name: 'Paul', last_name: 'Ngono', status: 'actif', permit_category: 'E', permit_expiry: '2036-06-30' };

/** Réponses du faux Knex : conteneur, véhicule, chauffeur, dernier rang du cycle, lignes écrites. */
function script({ container = ON_YARD, vehicle = TRACTOR, driver = DRIVER, lastSeq = 1, updated, insertMovement } = {}) {
  db.fake.when(CONTAINER_LOCK, container ? [container] : []);
  db.fake.when(VEHICLE_LOCK, vehicle ? [vehicle] : []);
  db.fake.when(DRIVER_READ, driver ? [driver] : []);
  db.fake.when(LAST_SEQ, [{ last: lastSeq }]);
  // La première règle qui correspond répond : un échec simulé se déclare ici, avant toute autre.
  db.fake.when(INSERT_MOVEMENT, insertMovement ?? [{ id: 90, movement_datetime: '2026-10-19T10:00:00.000Z' }]);
  db.fake.when(UPDATE_CONTAINER, (entry) => [{ ...container, ...updated, _sql: entry.sql }]);
}

const find = (pattern) => db.fake.find(pattern);

/** Colonnes → valeurs d'un INSERT (Knex trie les colonnes ; une valeur brute reste telle quelle). */
function insertedRow({ sql, bindings }) {
  const columns = sql.match(/\(([^)]+)\) values/)[1].split(', ').map((column) => column.replace(/"/g, ''));
  const values = sql.match(/values \((.+?)\)(?: returning|$)/)[1].split(', ');
  return Object.fromEntries(columns.map((column, index) => [column, /^\$\d+$/.test(values[index]) ? bindings[Number(values[index].slice(1)) - 1] : values[index]]));
}

/** Colonnes → valeurs d'un UPDATE ... SET. */
function updatedRow({ sql, bindings }) {
  const set = sql.match(/ set (.+?) where/)[1].split(', ');
  return Object.fromEntries(
    set.map((assignment) => {
      const [column, value] = assignment.split(' = ');
      return [column.replace(/"/g, ''), /^\$\d+$/.test(value) ? bindings[Number(value.slice(1)) - 1] : value];
    })
  );
}

const writes = () => db.fake.sql().filter((sql) => /^(insert|update|delete)/.test(sql));

// ─── Arrivée ──────────────────────────────────────────────────────────────────

describe('recordArrival', () => {
  it('writes the first step of the cycle: an IN of rank 1 for the new container', async () => {
    db.fake.when(INSERT_MOVEMENT, [{ id: 1 }]);

    await lifecycle.recordArrival(db, { id: 5 }, { userId: 3, at: '2026-10-19T09:00:00.000Z', source: 'app' });

    expect(insertedRow(find(INSERT_MOVEMENT)[0])).toEqual({
      container_id: 5,
      movement_type: 'IN',
      seq: 1,
      movement_datetime: '2026-10-19T09:00:00.000Z',
      vehicle_id: null,
      driver_id: null,
      user_id: 3,
      source: 'app',
    });
  });
});

// ─── Sortie ───────────────────────────────────────────────────────────────────

describe('recordOut', () => {
  it('returns null for an unknown container, without writing', async () => {
    script({ container: null });

    await expect(lifecycle.recordOut(99, { vehicle_id: 7 }, db)).resolves.toBeNull();
    expect(writes()).toEqual([]);
  });

  it('writes the exit, the new status and the mission, in one transaction, locking the container first', async () => {
    script();

    const result = await lifecycle.recordOut(5, { vehicle_id: 7, user_id: 3 });

    const sql = db.fake.sql();
    // Une transaction propre : tout ou rien.
    expect(sql[0]).toMatch(/^begin/i);
    expect(sql.at(-1)).toMatch(/^commit/i);
    // Ordre des verrous : conteneur, puis véhicule.
    expect(sql.findIndex((s) => CONTAINER_LOCK.test(s))).toBeLessThan(sql.findIndex((s) => VEHICLE_LOCK.test(s)));

    expect(insertedRow(find(INSERT_MOVEMENT)[0])).toMatchObject({
      container_id: 5,
      movement_type: 'OUT',
      seq: 2,
      vehicle_id: 7,
      driver_id: 12,
      user_id: 3,
      source: 'app',
      movement_datetime: 'CURRENT_TIMESTAMP',
    });
    expect(updatedRow(find(UPDATE_CONTAINER)[0])).toEqual({
      status: 'traite',
      is_processed: true,
      last_movement_type: 'OUT',
      departure_datetime: 'CURRENT_TIMESTAMP',
    });
    expect(result).toMatchObject({ id: 5, movement_id: 90 });
  });

  it('runs in the transaction of the caller (audit) without opening another', async () => {
    script();

    await db.transaction((trx) => lifecycle.recordOut(5, { vehicle_id: 7 }, trx));

    const begins = db.fake.sql().filter((sql) => /^begin/i.test(sql));
    expect(begins).toHaveLength(1);
  });

  it('opens the mission of the vehicle and sends it on mission', async () => {
    script();

    await lifecycle.recordOut(5, { vehicle_id: 7, user_id: 3 }, db);

    expect(insertedRow(find(INSERT_MISSION)[0])).toMatchObject({
      vehicle_id: 7,
      container_id: 5,
      movement_id: 90,
      driver_id: 12,
      ended_at: null,
      created_by: 3,
    });
    expect(updatedRow(find(UPDATE_VEHICLE)[0])).toEqual({ status: 'en_mission' });
  });

  it('uses the driver chosen by the user rather than the one of the vehicle', async () => {
    script({ driver: { ...DRIVER, id: 20 } });

    await lifecycle.recordOut(5, { vehicle_id: 7, driver_id: 20 }, db);

    expect(find(DRIVER_READ)[0].bindings[0]).toBe(20);
    expect(insertedRow(find(INSERT_MOVEMENT)[0]).driver_id).toBe(20);
  });

  it('leaves the container « en cours » when the exit does not finish the treatment', async () => {
    script();

    await lifecycle.recordOut(5, { vehicle_id: 7, processed: false }, db);

    expect(updatedRow(find(UPDATE_CONTAINER)[0])).toMatchObject({ status: 'en_cours', is_processed: false, last_movement_type: 'OUT' });
  });

  it('numbers the exit after the last active movement (a second trip is rank 4)', async () => {
    script({ lastSeq: 3, container: { ...ON_YARD, status: 'en_cours' } });

    await lifecycle.recordOut(5, { vehicle_id: 7, processed: false }, db);

    expect(insertedRow(find(INSERT_MOVEMENT)[0]).seq).toBe(4);
  });

  describe('rules of the application (source « app »)', () => {
    it('requires a vehicle (400), without writing', async () => {
      script();

      await expect(lifecycle.recordOut(5, {}, db)).rejects.toMatchObject({ status: 400, message: 'Le véhicule est requis pour une sortie.' });
      expect(writes()).toEqual([]);
    });

    it('requires a driver when the vehicle has none (400)', async () => {
      script({ vehicle: { ...TRACTOR, driver_id: null } });

      await expect(lifecycle.recordOut(5, { vehicle_id: 7 }, db)).rejects.toMatchObject({
        status: 400,
        message: "Le chauffeur est requis : ce véhicule n'a pas de chauffeur affecté, choisissez-en un.",
      });
      expect(writes()).toEqual([]);
    });

    it('refuses a driver out of service (409), naming the reason', async () => {
      script({ driver: { ...DRIVER, status: 'inactif', status_reason: 'conge' } });

      await expect(lifecycle.recordOut(5, { vehicle_id: 7 }, db)).rejects.toMatchObject({
        status: 409,
        message: 'Le chauffeur Paul Ngono est hors service (Congé) : choisissez un chauffeur en service.',
      });
      expect(writes()).toEqual([]);
    });

    it('refuses a driver whose permit has expired (409)', async () => {
      script({ driver: { ...DRIVER, permit_expiry: '2020-01-31' } });

      await expect(lifecycle.recordOut(5, { vehicle_id: 7 }, db)).rejects.toMatchObject({
        status: 409,
        message: "Le permis de Paul Ngono a expiré le 31/01/2020 : ce chauffeur est hors service jusqu'au renouvellement du permis.",
      });
      expect(writes()).toEqual([]);
    });

    it('refuses a driver whose permit does not allow the vehicle (409), even the one assigned to it', async () => {
      script({ driver: { ...DRIVER, permit_category: 'C' } });

      await expect(lifecycle.recordOut(5, { vehicle_id: 7 }, db)).rejects.toMatchObject({
        status: 409,
        message: 'Le permis de Paul Ngono (catégorie C) ne permet pas de conduire un tracteur + semi-remorque : catégorie E exigée.',
      });
      expect(writes()).toEqual([]);
    });

    it('refuses an unknown or deleted driver (404)', async () => {
      script({ driver: null });

      await expect(lifecycle.recordOut(5, { vehicle_id: 7, driver_id: 88 }, db)).rejects.toMatchObject({
        status: 404,
        message: "Le chauffeur #88 n'existe pas.",
      });
      expect(writes()).toEqual([]);
    });

    it('refuses an unknown or deleted vehicle (404)', async () => {
      script({ vehicle: null });

      await expect(lifecycle.recordOut(5, { vehicle_id: 77 }, db)).rejects.toMatchObject({
        status: 404,
        message: "Le véhicule #77 n'existe pas.",
      });
      expect(writes()).toEqual([]);
    });

    it.each([
      [
        'a lone trailer (former type)',
        { ...TRACTOR, type: 'REMORQUE', plate_number: 'CMSRLT0001' },
        '40HC',
        'CMSRLT0001 est une remorque seule (ancien type) : choisissez le tracteur qui la tire, ou un camion porteur.',
      ],
      [
        'a rigid truck with a 40-foot container',
        { ...TRACTOR, type: 'PORTEUR', plate_number: 'CMPO0001' },
        '40FT',
        'Le camion porteur CMPO0001 transporte des conteneurs de 20 pieds au plus : ce conteneur est un 40FT. Choisissez un tracteur + semi-remorque.',
      ],
      ['a vehicle in maintenance', { ...TRACTOR, status: 'maintenance' }, '20FT', 'Le véhicule TRSRLT0018 est en maintenance : il ne peut pas partir en mission.'],
      [
        'a vehicle already on a mission (one at a time)',
        { ...TRACTOR, status: 'en_mission' },
        '20FT',
        'Le véhicule TRSRLT0018 est déjà en mission : terminez-la avant de lui confier un autre conteneur.',
      ],
    ])('refuses (409) %s, without writing anything', async (_label, vehicle, type, message) => {
      script({ vehicle, container: { ...ON_YARD, type } });

      await expect(lifecycle.recordOut(5, { vehicle_id: 7 }, db)).rejects.toMatchObject({ status: 409, message });
      expect(writes()).toEqual([]);
    });

    it('lets a rigid truck carry a 20-foot container', async () => {
      script({ vehicle: { ...TRACTOR, type: 'PORTEUR' }, container: { ...ON_YARD, type: '20FT' } });

      await lifecycle.recordOut(5, { vehicle_id: 7 }, db);

      expect(find(INSERT_MISSION)).toHaveLength(1);
    });
  });

  describe('state of the container', () => {
    it('refuses a container already treated (409)', async () => {
      script({ container: TREATED });

      await expect(lifecycle.recordOut(5, { vehicle_id: 7 }, db)).rejects.toMatchObject({
        status: 409,
        message: 'Ce conteneur est déjà marqué comme traité.',
      });
      expect(writes()).toEqual([]);
    });

    it('refuses a container that has already left (409): its return comes first', async () => {
      script({ container: OUT_NOT_TREATED });

      await expect(lifecycle.recordOut(5, { vehicle_id: 7 }, db)).rejects.toMatchObject({
        status: 409,
        message: 'Ce conteneur est déjà sorti : enregistrez son retour avant une nouvelle sortie.',
      });
      expect(writes()).toEqual([]);
    });
  });

  describe('concurrency', () => {
    it('turns two simultaneous exits (same rank of the cycle) into a readable 409', async () => {
      script({
        insertMovement: () => {
          throw pgError('23505', 'uq_container_movements_active_seq');
        },
      });

      await expect(lifecycle.recordOut(5, { vehicle_id: 7 }, db)).rejects.toMatchObject({
        status: 409,
        message: "Ce conteneur vient d'être modifié par une autre personne : actualisez la page.",
      });
    });

    it('turns two simultaneous missions of the same vehicle into a readable 409', async () => {
      script();
      db.fake.when(INSERT_MISSION, () => {
        throw pgError('23505', 'vehicle_missions_one_open_per_vehicle');
      });

      await expect(lifecycle.recordOut(5, { vehicle_id: 7 }, db)).rejects.toMatchObject({
        status: 409,
        message: 'Le véhicule TRSRLT0018 vient de partir en mission : actualisez la page, puis choisissez-en un autre.',
      });
    });

    it('does not hide any other database error', async () => {
      script();
      db.fake.when(INSERT_MISSION, () => {
        throw pgError('08006');
      });

      await expect(lifecycle.recordOut(5, { vehicle_id: 7 }, db)).rejects.toMatchObject({ code: '08006' });
    });
  });

  describe('historical exit (file import)', () => {
    it('needs neither vehicle nor driver, and dates the exit from the file', async () => {
      script();

      await lifecycle.recordOut(5, { source: 'import', occurred_at: '2026-04-01T08:30:00+01:00', user_id: null }, db);

      expect(insertedRow(find(INSERT_MOVEMENT)[0])).toMatchObject({
        movement_type: 'OUT',
        vehicle_id: null,
        driver_id: null,
        source: 'import',
        movement_datetime: '2026-04-01T08:30:00+01:00',
      });
      expect(updatedRow(find(UPDATE_CONTAINER)[0])).toMatchObject({ departure_datetime: '2026-04-01T08:30:00+01:00', status: 'traite' });
      expect(find(INSERT_MISSION)).toHaveLength(0);
    });

    it('records a mission already over, without changing the vehicle status', async () => {
      script({ vehicle: { ...TRACTOR, status: 'en_mission' } });

      await lifecycle.recordOut(5, { source: 'import', vehicle_id: 7, occurred_at: '2026-04-01T08:30:00+01:00' }, db);

      // Terminée dès l'inscription : début et fin sont l'instant du mouvement (relu en base).
      const mission = insertedRow(find(INSERT_MISSION)[0]);
      expect(mission.ended_at).toBe('2026-10-19T10:00:00.000Z');
      expect(mission.started_at).toBe(mission.ended_at);
      expect(find(UPDATE_VEHICLE)).toHaveLength(0);
    });
  });
});

// ─── Retour ───────────────────────────────────────────────────────────────────

describe('recordIn', () => {
  it('returns null for an unknown container', async () => {
    script({ container: null });
    await expect(lifecycle.recordIn(99, {}, db)).resolves.toBeNull();
    expect(writes()).toEqual([]);
  });

  it('puts a container that left without being treated back on the yard, keeping it « en cours »', async () => {
    script({ container: OUT_NOT_TREATED, lastSeq: 2 });

    await lifecycle.recordIn(5, { user_id: 3 }, db);

    expect(insertedRow(find(INSERT_MOVEMENT)[0])).toMatchObject({ movement_type: 'IN', seq: 3, user_id: 3, source: 'app' });
    const update = updatedRow(find(UPDATE_CONTAINER)[0]);
    expect(update).toEqual({ last_movement_type: 'IN' });
  });

  it('ends the mission opened by the exit and frees its vehicle', async () => {
    script({ container: OUT_NOT_TREATED, lastSeq: 2 });
    db.fake.when(/^update "vehicle_missions" set/, [{ vehicle_id: 7 }]);

    await lifecycle.recordIn(5, { user_id: 3 }, db);

    const mission = find(/^update "vehicle_missions" set/)[0];
    expect(mission.sql).toMatch(/where "container_id" = \$\d+ and "ended_at" is null and "cancelled_at" is null/);
    expect(updatedRow(mission)).toMatchObject({ ended_by: 3, ended_at: 'CURRENT_TIMESTAMP' });
    const vehicle = find(UPDATE_VEHICLE)[0];
    expect(vehicle.sql).toMatch(/where "id" = \$\d+ and "status" = \$\d+/);
    expect(vehicle.bindings).toEqual(expect.arrayContaining(['disponible', 7, 'en_mission']));
  });

  it('does not touch any vehicle when the exit had no open mission', async () => {
    script({ container: OUT_NOT_TREATED, lastSeq: 2 });

    await lifecycle.recordIn(5, {}, db);

    expect(find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('records the vehicle and driver of the return when given, and checks they exist', async () => {
    script({ container: OUT_NOT_TREATED, lastSeq: 2 });
    db.fake.when(/^select \* from "vehicles" where "id" = \$1 and "deleted_at" is null limit \$2$/, [TRACTOR]);

    await lifecycle.recordIn(5, { vehicle_id: 7, driver_id: 12 }, db);

    expect(insertedRow(find(INSERT_MOVEMENT)[0])).toMatchObject({ vehicle_id: 7, driver_id: 12 });
  });

  it('refuses an unknown vehicle or driver (404)', async () => {
    script({ container: OUT_NOT_TREATED, lastSeq: 2, vehicle: null });
    await expect(lifecycle.recordIn(5, { vehicle_id: 77 }, db)).rejects.toMatchObject({ status: 404, message: "Le véhicule #77 n'existe pas." });

    db.fake.reset();
    script({ container: OUT_NOT_TREATED, lastSeq: 2, driver: null });
    await expect(lifecycle.recordIn(5, { driver_id: 88 }, db)).rejects.toMatchObject({ status: 404, message: "Le chauffeur #88 n'existe pas." });
  });

  it('refuses a container already on the yard (409)', async () => {
    script({ container: ON_YARD });
    await expect(lifecycle.recordIn(5, {}, db)).rejects.toMatchObject({ status: 409, message: 'Ce conteneur est déjà sur le parc.' });
    expect(writes()).toEqual([]);
  });

  it('refuses a treated container (409): its treatment must be cancelled first', async () => {
    script({ container: TREATED });
    await expect(lifecycle.recordIn(5, {}, db)).rejects.toMatchObject({
      status: 409,
      message: 'Ce conteneur est traité : annulez son traitement avant de le remettre sur le parc.',
    });
    expect(writes()).toEqual([]);
  });

  it('turns two simultaneous returns into a readable 409', async () => {
    script({
      container: OUT_NOT_TREATED,
      lastSeq: 2,
      insertMovement: () => {
        throw pgError('23505', 'uq_container_movements_active_seq');
      },
    });
    await expect(lifecycle.recordIn(5, {}, db)).rejects.toMatchObject({
      status: 409,
      message: "Ce conteneur vient d'être modifié par une autre personne : actualisez la page.",
    });
  });
});

// ─── Traitement d'un conteneur sorti ──────────────────────────────────────────

describe('markTreated', () => {
  it('returns null for an unknown container', async () => {
    script({ container: null });
    await expect(lifecycle.markTreated(99, db)).resolves.toBeNull();
  });

  it('treats a container whose last movement is an exit, without a new movement', async () => {
    script({ container: OUT_NOT_TREATED });

    await lifecycle.markTreated(5, db);

    expect(updatedRow(find(UPDATE_CONTAINER)[0])).toEqual({ status: 'traite', is_processed: true });
    expect(find(INSERT_MOVEMENT)).toHaveLength(0);
  });

  it('refuses a container that never left: only a container with an OUT can be treated (409)', async () => {
    script({ container: ON_YARD });
    await expect(lifecycle.markTreated(5, db)).rejects.toMatchObject({
      status: 409,
      message: "Seul un conteneur sorti peut être marqué comme traité : enregistrez d'abord sa sortie.",
    });
    expect(writes()).toEqual([]);
  });

  it('refuses a container already treated (409)', async () => {
    script({ container: TREATED });
    await expect(lifecycle.markTreated(5, db)).rejects.toMatchObject({ status: 409, message: 'Ce conteneur est déjà marqué comme traité.' });
  });

  it('refuses a container that came back (last movement IN)', async () => {
    script({ container: { ...OUT_NOT_TREATED, last_movement_type: 'IN' } });
    await expect(lifecycle.markTreated(5, db)).rejects.toMatchObject({ status: 409 });
  });
});

// ─── Annulation du traitement ─────────────────────────────────────────────────

describe('cancelProcessing', () => {
  const LAST_OUT = /^select "id" from "container_movements" where "container_id" = \$1 and "movement_type" = \$2 and "cancelled_at" is null order by "seq" desc limit \$3$/;
  const CANCEL_MOVEMENT = /^update "container_movements" set/;
  const REMAINING = /^select count\(\*\) as "count", max\("movement_datetime"\) as "last" from "container_movements"/;
  const BOOKING = /^select \* from "bookings" where "id" = \$1 limit \$2$/;
  const CANCEL_MISSION = /^update "vehicle_missions" set/;

  function scriptCancel({ container = TREATED, booking = { id: 10, deleted_at: null }, last = { id: 31 }, remaining = { count: 0, last: null }, mission = [] } = {}) {
    script({ container });
    db.fake.when(BOOKING, booking ? [booking] : []);
    db.fake.when(LAST_OUT, last ? [last] : []);
    db.fake.when(CANCEL_MOVEMENT, [{ id: last?.id }]);
    db.fake.when(REMAINING, [remaining]);
    db.fake.when(CANCEL_MISSION, mission);
    db.fake.when(UPDATE_VEHICLE, [{ id: 7 }]);
  }

  it('returns null for an unknown container', async () => {
    script({ container: null });
    await expect(lifecycle.cancelProcessing(99, { reason: 'x', userId: 2 }, db)).resolves.toBeNull();
  });

  it('cancels the last active exit (never deleted) and puts the container back on the yard', async () => {
    scriptCancel();

    const result = await lifecycle.cancelProcessing(5, { reason: 'Mauvais conteneur scanné', userId: 2 }, db);

    const cancel = find(CANCEL_MOVEMENT)[0];
    expect(cancel.sql).toMatch(/where "id" = \$\d+ returning "id"$/);
    expect(updatedRow(cancel)).toEqual({ cancelled_at: 'CURRENT_TIMESTAMP', cancelled_by: 2, cancel_reason: 'Mauvais conteneur scanné' });
    expect(cancel.bindings).toContain(31);
    expect(find(/^delete/)).toHaveLength(0);
    expect(updatedRow(find(UPDATE_CONTAINER)[0])).toEqual({
      status: 'en_attente',
      is_processed: false,
      last_movement_type: 'IN',
      departure_datetime: null,
    });
    expect(result).toMatchObject({ id: 5, cancelled_movement_id: 31, freed_vehicle_id: null });
  });

  it('only targets the LAST exit: earlier trips of the same container are kept', async () => {
    scriptCancel();

    await lifecycle.cancelProcessing(5, { reason: 'Erreur', userId: 2 }, db);

    // Lecture de la dernière sortie active (rang le plus haut), puis mise à jour de cette seule ligne.
    expect(find(LAST_OUT)).toHaveLength(1);
    expect(find(CANCEL_MOVEMENT)[0].sql).not.toMatch(/"container_id"/);
  });

  it('leaves the container « en cours » when it still has an earlier active exit', async () => {
    scriptCancel({ remaining: { count: 1, last: '2026-10-10T08:00:00.000Z' } });

    await lifecycle.cancelProcessing(5, { reason: 'Erreur', userId: 2 }, db);

    expect(updatedRow(find(UPDATE_CONTAINER)[0])).toMatchObject({ status: 'en_cours', departure_datetime: '2026-10-10T08:00:00.000Z' });
  });

  it('cancels the mission born from this exit and frees its vehicle when it was in progress', async () => {
    scriptCancel({ mission: [{ vehicle_id: 7, ended_at: null }] });

    const result = await lifecycle.cancelProcessing(5, { reason: 'Erreur', userId: 2 }, db);

    const mission = find(CANCEL_MISSION)[0];
    expect(mission.sql).toMatch(/where "movement_id" = \$\d+ and "cancelled_at" is null/);
    expect(mission.bindings).toContain(31);
    expect(find(UPDATE_VEHICLE)[0].bindings).toEqual(expect.arrayContaining(['disponible', 7, 'en_mission']));
    expect(result.freed_vehicle_id).toBe(7);
  });

  it('cancels an already ended mission without touching the vehicle', async () => {
    scriptCancel({ mission: [{ vehicle_id: 7, ended_at: '2026-10-01T10:00:00Z' }] });

    await lifecycle.cancelProcessing(5, { reason: 'Erreur', userId: 2 }, db);

    expect(find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it.each([
    ['en_attente', ON_YARD],
    ['en_cours', OUT_NOT_TREATED],
  ])('refuses (409) a container that is not treated (%s)', async (_status, container) => {
    scriptCancel({ container });

    await expect(lifecycle.cancelProcessing(5, { reason: 'x', userId: 2 }, db)).rejects.toMatchObject({
      status: 409,
      message: "Ce conteneur n'est pas marqué comme traité.",
    });
    expect(writes()).toEqual([]);
  });

  it('refuses (409) on a deleted booking: it would hold an unprocessed container again', async () => {
    scriptCancel({ booking: { id: 10, deleted_at: '2026-10-01' } });

    await expect(lifecycle.cancelProcessing(5, { reason: 'x', userId: 2 }, db)).rejects.toMatchObject({
      status: 409,
      message: 'Impossible : le booking de ce conteneur a été supprimé.',
    });
    expect(writes()).toEqual([]);
  });

  it('refuses (409) when no active exit exists (inconsistent data), without writing', async () => {
    scriptCancel({ last: null });

    await expect(lifecycle.cancelProcessing(5, { reason: 'x', userId: 2 }, db)).rejects.toMatchObject({ status: 409 });
    expect(writes()).toEqual([]);
  });

  it('runs inside one transaction when none is given', async () => {
    scriptCancel();

    await lifecycle.cancelProcessing(5, { reason: 'x', userId: 2 });

    const sql = db.fake.sql();
    expect(sql[0]).toMatch(/^begin/i);
    expect(sql.at(-1)).toMatch(/^commit/i);
  });
});

describe('cancelExit', () => {
  const LAST_OUT = /^select "id" from "container_movements" where "container_id" = \$1 and "movement_type" = \$2 and "cancelled_at" is null order by "seq" desc limit \$3$/;
  const REMAINING = /^select count\(\*\) as "count", max\("movement_datetime"\) as "last" from "container_movements"/;
  const BOOKING = /^select \* from "bookings" where "id" = \$1 limit \$2$/;

  function scriptCancel({ container, remaining = { count: 0, last: null }, last = { id: 31 } }) {
    script({ container });
    db.fake.when(BOOKING, [{ id: 10, deleted_at: null }]);
    db.fake.when(LAST_OUT, last ? [last] : []);
    db.fake.when(/^update "container_movements" set/, [{ id: last?.id }]);
    db.fake.when(REMAINING, [remaining]);
    db.fake.when(/^update "vehicle_missions" set/, [{ vehicle_id: 7, ended_at: null }]);
    db.fake.when(UPDATE_VEHICLE, [{ id: 7 }]);
  }

  it('cancels the exit of a container still out (en cours) and puts it back on the yard', async () => {
    scriptCancel({ container: OUT_NOT_TREATED });

    const result = await lifecycle.cancelExit(5, { reason: 'Sortie saisie par erreur', userId: 2 }, db);

    expect(updatedRow(find(UPDATE_CONTAINER)[0])).toEqual({
      status: 'en_attente',
      is_processed: false,
      last_movement_type: 'IN',
      departure_datetime: null,
    });
    expect(result).toMatchObject({ cancelled_movement_id: 31, freed_vehicle_id: 7 });
  });

  it('also cancels the exit of a treated container', async () => {
    scriptCancel({ container: TREATED });
    await expect(lifecycle.cancelExit(5, { reason: 'Erreur', userId: 2 }, db)).resolves.toMatchObject({ cancelled_movement_id: 31 });
  });

  it('refuses (409) a container that is on the yard: there is no exit to cancel', async () => {
    scriptCancel({ container: ON_YARD });

    await expect(lifecycle.cancelExit(5, { reason: 'x', userId: 2 }, db)).rejects.toMatchObject({
      status: 409,
      message: "Ce conteneur n'est pas sorti : il n'y a aucune sortie à annuler.",
    });
    expect(writes()).toEqual([]);
  });

  it('refuses (409) a container that came back after its last exit (last movement IN)', async () => {
    scriptCancel({ container: { ...OUT_NOT_TREATED, last_movement_type: 'IN' } });
    await expect(lifecycle.cancelExit(5, { reason: 'x', userId: 2 }, db)).rejects.toMatchObject({ status: 409 });
    expect(writes()).toEqual([]);
  });

  it('returns null for an unknown container', async () => {
    script({ container: null });
    await expect(lifecycle.cancelExit(99, { reason: 'x', userId: 2 }, db)).resolves.toBeNull();
  });
});
