jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());
// Jour fixé (Douala) : « expiré », « expire bientôt » et les bornes de date en dépendent.
jest.mock('../../constants/drivers', () => ({
  ...jest.requireActual('../../constants/drivers'),
  doualaToday: () => '2026-10-14',
}));

const db = require('../../config/db');
const { pgError } = require('../../../test/fakeDb');
const driverModel = require('../driverModel');

const VALID = Object.freeze({
  first_name: 'Jean',
  last_name: 'Mbarga',
  phone: '699 00 11 22',
  email: 'jean@sobro.cm',
  permit_number: 'CM-PL-000001',
  permit_category: 'C',
  permit_expiry: '2027-06-30',
});
const DRIVER = Object.freeze({
  id: 4,
  first_name: 'Jean',
  last_name: 'Mbarga',
  phone: '+237699001122',
  email: 'jean@sobro.cm',
  permit_number: 'CM-PL-000001',
  permit_category: 'C',
  permit_expiry: '2027-06-30',
  status: 'actif',
  deleted_at: null,
});
const VEHICLE = Object.freeze({ id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR', status: 'disponible', driver_id: null, deleted_at: null });

// Requêtes reconnues par leur SQL compilé (vrai dialecte PostgreSQL de Knex).
const SELECT_ACTIVE = /^select \* from "drivers" where "id" = \$1 and "deleted_at" is null/;
const SELECT_OTHER_DRIVER = /^select \* from "drivers" where "id" = \$1 limit/;
const PERMIT_LOOKUP = /^select \* from "drivers" where "permit_number" = \$1/;
const SELECT_VEHICLE = /^select \* from "vehicles" where "id" = \$1 and "deleted_at" is null/;
const DRIVER_VEHICLE = /^select "id", "plate_number", "type", "status" from "vehicles" where "driver_id" = \$1/;
const MOVEMENTS_COUNT = /^select count\(\*\) as "movements" from "container_movements"/;
const INSERT = /^insert into "drivers"/;
const UPDATE = /^update "drivers"/;
const UPDATE_VEHICLE = /^update "vehicles"/;
// Décompte d'une pagination (la requête de données contient aussi des sous-comptages).
const COUNT = /^select count\(\*\) as "count"/;

afterEach(() => {
  db.fake.reset();
});

describe('create — téléphone au format E.164', () => {
  it.each([
    ['699 00 11 22', '+237699001122'],
    ['+237 699-00-11-22', '+237699001122'],
    ['00237 699001122', '+237699001122'],
  ])('stores "%s" as %s', async (raw, e164) => {
    db.fake.when(INSERT, [{ id: 1, phone: e164 }]);

    await driverModel.create({ ...VALID, phone: raw });

    expect(db.fake.find(INSERT)[0].bindings).toContain(e164);
  });

  it('stores an empty phone as null', async () => {
    db.fake.when(INSERT, [{ id: 1 }]);

    await driverModel.create({ ...VALID, phone: '   ' });

    expect(db.fake.find(INSERT)[0].bindings).toContain(null);
  });

  it('refuses an unreadable phone (400) instead of truncating it', async () => {
    await expect(driverModel.create({ ...VALID, phone: '12' })).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining('Numéro de téléphone invalide : "12"'),
    });
    expect(db.fake.find(INSERT)).toHaveLength(0);
  });

  it('returns the full E.164 number, never truncated', async () => {
    db.fake.when(INSERT, [{ ...DRIVER }]);

    const driver = await driverModel.create(VALID);

    expect(driver.phone).toBe('+237699001122');
  });
});

describe('create', () => {
  it('inserts a cleaned driver, active by default, and reports its permit state', async () => {
    db.fake.when(INSERT, [{ ...DRIVER }]);

    const driver = await driverModel.create({
      ...VALID,
      first_name: '  Jean  ',
      last_name: ' Mbarga   Ndzana ',
      email: ' Jean@SOBRO.cm ',
      permit_number: ' cm-pl 000001 ',
      permit_category: 'c',
      unknown: 'ignoré',
    });

    const { bindings, sql } = db.fake.find(INSERT)[0];
    expect(sql).not.toContain('unknown');
    expect(bindings).toEqual(
      expect.arrayContaining(['Jean', 'Mbarga Ndzana', 'jean@sobro.cm', 'CM-PL000001', 'C', '2027-06-30', 'actif'])
    );
    expect(driver).toMatchObject({ id: 4, full_name: 'Jean Mbarga', permit_status: 'valid', permit_days_left: 259 });
  });

  it('checks the permit number first and refuses a duplicate (409) naming its holder', async () => {
    db.fake.when(PERMIT_LOOKUP, [{ id: 9, first_name: 'Paul', last_name: 'Essomba' }]);

    await expect(driverModel.create(VALID)).rejects.toMatchObject({
      status: 409,
      message: 'Le numéro de permis « CM-PL-000001 » est déjà attribué à Paul Essomba.',
    });
    expect(db.fake.find(INSERT)).toHaveLength(0);
    // Seuls les chauffeurs non supprimés comptent : un permis supprimé peut être réattribué.
    expect(db.fake.find(PERMIT_LOOKUP)[0].sql).toContain('"deleted_at" is null');
  });

  it('translates a permit collision raised by the database (concurrent writes) into the same 409', async () => {
    db.fake.when(INSERT, () => {
      throw pgError('23505', 'drivers_permit_number_active_unique');
    });

    await expect(driverModel.create(VALID)).rejects.toMatchObject({
      status: 409,
      message: 'Le numéro de permis « CM-PL-000001 » est déjà attribué à un autre chauffeur.',
    });
  });

  it('lets unrelated database errors through untouched', async () => {
    const failure = pgError('23505', 'another_constraint');
    db.fake.when(INSERT, () => {
      throw failure;
    });

    await expect(driverModel.create(VALID)).rejects.toBe(failure);
  });

  it.each([
    ['first_name', '', 'Le prénom est obligatoire.'],
    ['first_name', '   ', 'Le prénom est obligatoire.'],
    ['first_name', undefined, 'Le prénom est obligatoire.'],
    ['last_name', null, 'Le nom est obligatoire.'],
    ['last_name', '   ', 'Le nom est obligatoire.'],
    ['first_name', 'J', 'Le prénom doit contenir au moins 2 caractères.'],
    ['last_name', 'M'.repeat(101), 'Le nom ne doit pas dépasser 100 caractères.'],
  ])('refuses %s = %p (400)', async (field, value, message) => {
    await expect(driverModel.create({ ...VALID, [field]: value })).rejects.toMatchObject({ status: 400, message });
    expect(db.fake.queries).toHaveLength(0);
  });

  it.each([
    ['permit_number', undefined, 'Le numéro de permis est obligatoire.'],
    ['permit_number', '', 'Le numéro de permis est obligatoire.'],
    ['permit_category', null, 'La catégorie du permis est obligatoire.'],
    ['permit_expiry', '', "La date d'expiration du permis est obligatoire."],
  ])('requires the permit (%s = %p)', async (field, value, message) => {
    await expect(driverModel.create({ ...VALID, [field]: value })).rejects.toMatchObject({ status: 400, message });
  });

  it.each(['AB', 'CM_PL_1', 'CM.PL.1', 'é'.repeat(5), 'A'.repeat(51)])('refuses the permit number %p (400)', async (permit_number) => {
    await expect(driverModel.create({ ...VALID, permit_number })).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining('Numéro de permis invalide'),
    });
  });

  it.each(['F', 'AB', '1', 'Z'])('refuses the category %p (400, A to E only)', async (permit_category) => {
    await expect(driverModel.create({ ...VALID, permit_category })).rejects.toMatchObject({
      status: 400,
      message: `Catégorie de permis invalide : « ${permit_category} ». Valeurs acceptées : A, B, C, D, E.`,
    });
  });

  it.each(['A', 'B', 'C', 'D', 'E', 'e'])('accepts the category %p', async (permit_category) => {
    db.fake.when(INSERT, [{ ...DRIVER }]);

    await expect(driverModel.create({ ...VALID, permit_category })).resolves.toBeDefined();
  });

  it.each(['2027-02-29', '2027-13-01', '30/06/2027', '2027-6-30', 'demain', '2027-06-30T00:00:00Z'])(
    'refuses the invalid expiry date %p (400)',
    async (permit_expiry) => {
      await expect(driverModel.create({ ...VALID, permit_expiry })).rejects.toMatchObject({
        status: 400,
        message: expect.stringContaining("Date d'expiration invalide"),
      });
    }
  );

  it('refuses an already expired permit (400)', async () => {
    await expect(driverModel.create({ ...VALID, permit_expiry: '2026-10-13' })).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining('déjà expiré (le 13/10/2026)'),
    });
  });

  it('accepts a permit expiring today (still valid, flagged as expiring)', async () => {
    db.fake.when(INSERT, [{ ...DRIVER, permit_expiry: '2026-10-14' }]);

    await expect(driverModel.create({ ...VALID, permit_expiry: '2026-10-14' })).resolves.toMatchObject({
      permit_status: 'expiring',
      permit_days_left: 0,
    });
  });

  it('flags a permit expiring within 30 days so the caller can warn', async () => {
    db.fake.when(INSERT, [{ ...DRIVER, permit_expiry: '2026-11-05' }]);

    await expect(driverModel.create({ ...VALID, permit_expiry: '2026-11-05' })).resolves.toMatchObject({
      permit_status: 'expiring',
      permit_days_left: 22,
    });
  });

  it('refuses an expiry date more than 20 years away (typo guard)', async () => {
    await expect(driverModel.create({ ...VALID, permit_expiry: '2207-06-30' })).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining('trop lointaine'),
    });
    await expect(driverModel.create({ ...VALID, permit_expiry: '2046-10-15' })).rejects.toMatchObject({ status: 400 });
  });

  it.each(['pas-un-email', 'a@b', 'a b@c.cm'])('refuses the email %p (400)', async (email) => {
    await expect(driverModel.create({ ...VALID, email })).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining('Adresse e-mail invalide'),
    });
  });

  it('accepts an empty email (stored as null)', async () => {
    db.fake.when(INSERT, [{ ...DRIVER, email: null }]);

    await driverModel.create({ ...VALID, email: '  ' });

    expect(db.fake.find(INSERT)[0].bindings).toContain(null);
  });

  it('refuses an unknown status (400)', async () => {
    await expect(driverModel.create({ ...VALID, status: 'suspendu' })).rejects.toMatchObject({
      status: 400,
      message: 'Statut invalide : « suspendu ». Valeurs acceptées : actif, inactif.',
    });
  });

  it('refuses a driver created out of service (400): the reason is given from his record', async () => {
    await expect(driverModel.create({ ...VALID, status: 'inactif' })).rejects.toMatchObject({
      status: 400,
      message: 'Un nouveau chauffeur est enregistré en service : mettez-le hors service ensuite depuis sa fiche, avec un motif.',
    });
    expect(db.fake.find(INSERT)).toHaveLength(0);
  });

  it('never writes the out-of-service fields from a creation form', async () => {
    db.fake.when(INSERT, [{ ...DRIVER }]);

    await driverModel.create({ ...VALID, status_reason: 'conge', status_note: 'x', status_changed_by: 1 });

    expect(db.fake.find(INSERT)[0].sql).not.toMatch(/status_reason|status_note|status_changed_by/);
  });
});

describe('update', () => {
  it('returns null for a missing or deleted driver', async () => {
    await expect(driverModel.update(99, { first_name: 'Paul' })).resolves.toBeNull();
    expect(db.fake.find(UPDATE)).toHaveLength(0);
    expect(db.fake.find(SELECT_ACTIVE)[0].sql).toContain('"deleted_at" is null');
  });

  it('writes only the fields that changed', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(UPDATE, [{ ...DRIVER, first_name: 'Paul' }]);

    const driver = await driverModel.update(4, { first_name: 'Paul', last_name: 'Mbarga', permit_number: 'CM-PL-000001' });

    const [update] = db.fake.find(UPDATE);
    expect(update.sql).toMatch(/^update "drivers" set "first_name" = \$1 where "id" = \$2 and "deleted_at" is null returning \*/);
    expect(update.bindings).toEqual(['Paul', 4]);
    expect(driver).toMatchObject({ first_name: 'Paul', full_name: 'Paul Mbarga' });
    // Numéro inchangé : ni revérifié ni réécrit.
    expect(db.fake.find(PERMIT_LOOKUP)).toHaveLength(0);
  });

  it('skips the write when nothing changes', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]);

    await expect(driverModel.update(4, { first_name: 'Jean', phone: '+237 699 00 11 22' })).resolves.toMatchObject({ id: 4 });
    expect(db.fake.find(UPDATE)).toHaveLength(0);
  });

  it.each([
    ['677 00 11 22', '+237677001122'],
    ['+237 677-00-11-22', '+237677001122'],
  ])('stores the phone "%s" as %s', async (raw, e164) => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(UPDATE, [{ ...DRIVER, phone: e164 }]);

    await driverModel.update(4, { phone: raw });

    expect(db.fake.find(UPDATE)[0].bindings).toEqual([e164, 4]);
  });

  it('refuses a duplicate permit number (409) when it changes, excluding the driver itself', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(PERMIT_LOOKUP, [{ id: 9, first_name: 'Paul', last_name: 'Essomba' }]);

    await expect(driverModel.update(4, { permit_number: 'cm-pl-000002' })).rejects.toMatchObject({
      status: 409,
      message: 'Le numéro de permis « CM-PL-000002 » est déjà attribué à Paul Essomba.',
    });
    const lookup = db.fake.find(PERMIT_LOOKUP)[0];
    expect(lookup.sql).toMatch(/not "id" = \$2/);
    expect(lookup.bindings.slice(0, 2)).toEqual(['CM-PL-000002', 4]);
    expect(db.fake.find(UPDATE)).toHaveLength(0);
  });

  it('translates a permit collision raised by the database into a 409', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(UPDATE, () => {
      throw pgError('23505', 'drivers_permit_number_active_unique');
    });

    await expect(driverModel.update(4, { permit_number: 'CM-PL-000002' })).rejects.toMatchObject({ status: 409 });
  });

  it('renews a permit with a future date', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(UPDATE, [{ ...DRIVER, permit_expiry: '2029-01-01' }]);

    await expect(driverModel.update(4, { permit_expiry: '2029-01-01' })).resolves.toMatchObject({ permit_status: 'valid' });
  });

  it('refuses to move the expiry to a past date (400)', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]);

    await expect(driverModel.update(4, { permit_expiry: '2026-01-01' })).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining('déjà expiré'),
    });
  });

  it('does not block editing a driver whose permit already expired, as long as the date is untouched', async () => {
    const expired = { ...DRIVER, permit_expiry: '2026-01-01' };
    db.fake.when(SELECT_ACTIVE, [expired]).when(UPDATE, [{ ...expired, last_name: 'Ndzana' }]);

    await expect(driverModel.update(4, { last_name: 'Ndzana', permit_expiry: '2026-01-01' })).resolves.toMatchObject({
      last_name: 'Ndzana',
      permit_status: 'expired',
    });
  });

  it('does not let a permit field be erased once set (400)', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]);

    await expect(driverModel.update(4, { permit_number: '' })).rejects.toMatchObject({
      status: 400,
      message: 'Le numéro de permis est obligatoire.',
    });
    await expect(driverModel.update(4, { permit_category: null })).rejects.toMatchObject({ status: 400 });
  });

  it('lets a legacy driver without permit stay without one while other fields change', async () => {
    const legacy = { ...DRIVER, permit_number: null, permit_category: null, permit_expiry: null };
    db.fake.when(SELECT_ACTIVE, [legacy]).when(UPDATE, [{ ...legacy, first_name: 'Paul' }]);

    const driver = await driverModel.update(4, { first_name: 'Paul', permit_number: '', permit_category: '', permit_expiry: null });

    expect(db.fake.find(UPDATE)[0].bindings).toEqual(['Paul', 4]);
    expect(driver).toMatchObject({ permit_status: 'none', permit_days_left: null });
  });

  it('validates the fields it is given (400)', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]);

    await expect(driverModel.update(4, { first_name: ' ' })).rejects.toMatchObject({ status: 400, message: 'Le prénom est obligatoire.' });
    await expect(driverModel.update(4, { permit_category: 'Z' })).rejects.toMatchObject({ status: 400 });
    await expect(driverModel.update(4, { status: 'absent' })).rejects.toMatchObject({ status: 400 });
    await expect(driverModel.update(4, { phone: '12' })).rejects.toMatchObject({ status: 400 });
  });

  it('refuses a status change from the edit form (400): it goes through the out-of-service actions', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]);

    await expect(driverModel.update(4, { status: 'inactif' })).rejects.toMatchObject({
      status: 400,
      message: 'Le statut se change avec « Mettre hors service » ou « Remettre en service » : le motif est enregistré.',
    });
    db.fake.reset();
    db.fake.when(SELECT_ACTIVE, [{ ...DRIVER, status: 'inactif', status_reason: 'conge' }]);
    await expect(driverModel.update(4, { status: 'actif' })).rejects.toMatchObject({ status: 400 });
    expect(db.fake.find(UPDATE)).toHaveLength(0);
  });

  it('accepts the current status sent back unchanged, without writing it', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(UPDATE, [{ ...DRIVER, first_name: 'Paul' }]);

    await driverModel.update(4, { status: 'actif', first_name: 'Paul' });

    expect(db.fake.find(UPDATE)[0].bindings).toEqual(['Paul', 4]);
  });

  it('refuses a permit category that no longer allows the vehicle the driver drives (409)', async () => {
    db.fake.when(SELECT_ACTIVE, [{ ...DRIVER, permit_category: 'E' }]).when(DRIVER_VEHICLE, [{ id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'disponible' }]);

    await expect(driverModel.update(4, { permit_category: 'C' })).rejects.toMatchObject({
      status: 409,
      message:
        'Jean Mbarga conduit le véhicule TRSRLT0018 : le permis de Jean Mbarga (catégorie C) ne permet pas de conduire un tracteur + semi-remorque : ' +
        'catégorie E exigée. Retirez-le de ce véhicule ou corrigez la catégorie.',
    });
    expect(db.fake.find(UPDATE)).toHaveLength(0);
  });

  it('accepts a category that still allows the vehicle, or a driver without vehicle', async () => {
    db.fake.when(SELECT_ACTIVE, [{ ...DRIVER, permit_category: 'E' }]).when(DRIVER_VEHICLE, [{ id: 7, plate_number: 'LT123AB', type: 'PORTEUR', status: 'disponible' }]).when(UPDATE, [DRIVER]);

    await driverModel.update(4, { permit_category: 'C' });

    expect(db.fake.find(UPDATE)).toHaveLength(1);
  });

  it('puts back in service a driver stopped by his expired permit as soon as it is renewed', async () => {
    const expired = { ...DRIVER, permit_expiry: '2026-10-01' };
    db.fake.when(SELECT_ACTIVE, [expired]).when(UPDATE, [{ ...expired, permit_expiry: '2031-10-01' }]);

    await expect(driverModel.update(4, { permit_expiry: '2031-10-01' })).resolves.toMatchObject({ status: 'actif', status_reason: null, status_auto: false });
  });
});

describe('effective status in what the API returns', () => {
  it('shows a driver whose permit expired as out of service, automatically, with its reason', async () => {
    db.fake.when(SELECT_ACTIVE, [{ ...DRIVER, permit_expiry: '2026-10-13' }]).when(UPDATE, [{ ...DRIVER, permit_expiry: '2026-10-13', first_name: 'Paul' }]);

    await expect(driverModel.update(4, { first_name: 'Paul' })).resolves.toMatchObject({
      status: 'inactif',
      status_reason: 'permis_expire',
      status_auto: true,
      permit_status: 'expired',
    });
  });
});

describe('setOutOfService', () => {
  const OUT = /^update "drivers" set "status" = \$1/;
  const LOCKED = /^select \* from "drivers" where "id" = \$1 and "deleted_at" is null limit \$2 for update/;

  it('returns null for a missing driver', async () => {
    await expect(driverModel.setOutOfService(99, { reason: 'conge' }, 1)).resolves.toBeNull();
    expect(db.fake.find(OUT)).toHaveLength(0);
  });

  it('records the reason, the details, the expected return, when and by whom — locking the driver', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(OUT, [{ ...DRIVER, status: 'inactif', status_reason: 'conge', status_note: 'Congé annuel', status_until: '2026-11-02' }]);

    const driver = await driverModel.setOutOfService(4, { reason: 'conge', note: '  Congé annuel ', until: '2026-11-02' }, 12);

    const { sql, bindings } = db.fake.find(OUT)[0];
    expect(sql).toBe(
      'update "drivers" set "status" = $1, "status_reason" = $2, "status_note" = $3, "status_until" = $4, "status_changed_at" = CURRENT_TIMESTAMP, ' +
        '"status_changed_by" = $5 where "id" = $6 and "deleted_at" is null returning *'
    );
    expect(bindings).toEqual(['inactif', 'conge', 'Congé annuel', '2026-11-02', 12, 4]);
    expect(driver).toMatchObject({ status: 'inactif', status_reason: 'conge', status_auto: false, previous_vehicle: null, previous: { status: 'actif', status_reason: null } });
    expect(db.fake.find(LOCKED)).toHaveLength(1);
    expect(db.fake.sql().at(-1)).toBe('COMMIT;');
  });

  it('stores an empty note and no return date as null', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(OUT, [{ ...DRIVER, status: 'inactif', status_reason: 'accident' }]);

    await driverModel.setOutOfService(4, { reason: 'accident', note: '  ' }, 12);

    expect(db.fake.find(OUT)[0].bindings).toEqual(['inactif', 'accident', null, null, 12, 4]);
  });

  it.each([
    [{ reason: 'permis_expire' }, 'Motif invalide : « permis_expire ». Motifs possibles : Congé, Suspension, Mise à pied, Indisponibilité temporaire, Accident, Autre motif.'],
    [{ reason: '' }, 'Le motif est obligatoire.'],
    [{ reason: 'autre' }, 'Précisez le motif « Autre » (3 caractères au moins).'],
    [{ reason: 'autre', note: 'ab' }, 'Précisez le motif « Autre » (3 caractères au moins).'],
    [{ reason: 'conge', note: 'x'.repeat(501) }, 'La précision ne doit pas dépasser 500 caractères.'],
    [{ reason: 'conge', until: '2026-10-13' }, 'Le retour prévu (13/10/2026) est déjà passé : choisissez une date à partir du 14/10/2026.'],
    [{ reason: 'conge', until: '2026-02-30' }, 'Date de retour prévu invalide : « 2026-02-30 ». Format attendu : AAAA-MM-JJ.'],
    [{ reason: 'conge', until: '2028-10-14' }, 'Le retour prévu (14/10/2028) est trop lointain : deux ans au plus.'],
  ])('refuses %j (400)', async (input, message) => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]);

    await expect(driverModel.setOutOfService(4, input, 12)).rejects.toMatchObject({ status: 400, message });
    expect(db.fake.find(OUT)).toHaveLength(0);
  });

  it('accepts a return expected today, which is the earliest', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(OUT, [{ ...DRIVER, status: 'inactif', status_reason: 'conge' }]);

    await driverModel.setOutOfService(4, { reason: 'conge', until: '2026-10-14' }, 12);

    expect(db.fake.find(OUT)[0].bindings).toContain('2026-10-14');
  });

  it('refuses a driver who drives a vehicle unless he is released from it (409)', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(DRIVER_VEHICLE, [{ id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'disponible' }]);

    await expect(driverModel.setOutOfService(4, { reason: 'conge' }, 12)).rejects.toMatchObject({
      status: 409,
      message: 'Jean Mbarga conduit le véhicule TRSRLT0018 : retirez-le de ce véhicule pour le mettre hors service.',
    });
    expect(db.fake.find(OUT)).toHaveLength(0);
    expect(db.fake.sql().at(-1)).toBe('ROLLBACK');
  });

  it('releases the vehicle in the same transaction when asked, the vehicle locked first', async () => {
    db.fake
      .when(SELECT_ACTIVE, [DRIVER])
      .when(DRIVER_VEHICLE, [{ id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'disponible' }])
      .when(UPDATE_VEHICLE, 1)
      .when(OUT, [{ ...DRIVER, status: 'inactif', status_reason: 'suspension' }]);

    const driver = await driverModel.setOutOfService(4, { reason: 'suspension', release_vehicle: true }, 12);

    expect(driver).toMatchObject({ vehicle: null, previous_vehicle: { id: 7, plate_number: 'TRSRLT0018' } });
    const sql = db.fake.sql();
    const vehicleLock = sql.findIndex((text) => /^select "id", "plate_number", "type", "status" from "vehicles" .* for update$/.test(text));
    const driverLock = sql.findIndex((text) => LOCKED.test(text));
    expect(vehicleLock).toBeGreaterThan(-1);
    expect(vehicleLock).toBeLessThan(driverLock);
    expect(db.fake.find(UPDATE_VEHICLE)[0].sql).toMatch(/^update "vehicles" set "driver_id" = \$1 where "id" = \$2 and "deleted_at" is null/);
  });

  it('refuses while the vehicle is on a mission (409), even with the release asked', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(DRIVER_VEHICLE, [{ id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR_SEMI', status: 'en_mission' }]);

    await expect(driverModel.setOutOfService(4, { reason: 'accident', release_vehicle: true }, 12)).rejects.toMatchObject({
      status: 409,
      message: 'Jean Mbarga est en mission avec le véhicule TRSRLT0018 : terminez la mission avant de le mettre hors service.',
    });
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('changes the reason or the expected return of a driver already out of service', async () => {
    const out = { ...DRIVER, status: 'inactif', status_reason: 'conge', status_until: '2026-10-20' };
    db.fake.when(SELECT_ACTIVE, [out]).when(OUT, [{ ...out, status_until: '2026-10-30' }]);

    const driver = await driverModel.setOutOfService(4, { reason: 'conge', until: '2026-10-30' }, 12);

    expect(driver.previous).toEqual({ status: 'inactif', status_reason: 'conge' });
  });
});

describe('putBackInService', () => {
  const BACK = /^update "drivers" set "status" = \$1, "status_reason" = \$2/;

  it('returns null for a missing driver', async () => {
    await expect(driverModel.putBackInService(99, 12)).resolves.toBeNull();
  });

  it('clears the reason and records when and by whom', async () => {
    db.fake.when(SELECT_ACTIVE, [{ ...DRIVER, status: 'inactif', status_reason: 'conge', status_note: 'x', status_until: '2026-10-20' }]).when(BACK, [DRIVER]);

    const driver = await driverModel.putBackInService(4, 12);

    const { sql, bindings } = db.fake.find(BACK)[0];
    expect(sql).toBe(
      'update "drivers" set "status" = $1, "status_reason" = $2, "status_note" = $3, "status_until" = $4, "status_changed_at" = CURRENT_TIMESTAMP, ' +
        '"status_changed_by" = $5 where "id" = $6 and "deleted_at" is null returning *'
    );
    expect(bindings).toEqual(['actif', null, null, null, 12, 4]);
    expect(driver).toMatchObject({ status: 'actif', previous: { status: 'inactif', status_reason: 'conge' } });
    expect(db.fake.find(SELECT_ACTIVE)[0].sql).toMatch(/for update$/);
  });

  it('refuses a driver already in service (409)', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]);

    await expect(driverModel.putBackInService(4, 12)).rejects.toMatchObject({ status: 409, message: 'Jean Mbarga est déjà en service.' });
  });

  it('refuses while the permit has expired (409): it must be renewed first, whatever the reason', async () => {
    const message = "Le permis de Jean Mbarga a expiré le 01/10/2026 : enregistrez d'abord le permis renouvelé (Modifier), il sera alors remis en service.";
    db.fake.when(SELECT_ACTIVE, [{ ...DRIVER, permit_expiry: '2026-10-01' }]);
    await expect(driverModel.putBackInService(4, 12)).rejects.toMatchObject({ status: 409, message });

    db.fake.reset();
    db.fake.when(SELECT_ACTIVE, [{ ...DRIVER, status: 'inactif', status_reason: 'conge', permit_expiry: '2026-10-01' }]);
    await expect(driverModel.putBackInService(4, 12)).rejects.toMatchObject({
      status: 409,
      message: "Le permis de Jean Mbarga a expiré le 01/10/2026 : enregistrez d'abord le permis renouvelé (Modifier) avant de le remettre en service.",
    });
    expect(db.fake.find(BACK)).toHaveLength(0);
  });
});

describe('findByPermitNumber', () => {
  it('looks the normalized number up among active drivers', async () => {
    db.fake.when(PERMIT_LOOKUP, [DRIVER]);

    await expect(driverModel.findByPermitNumber(' cm-pl 000001 ')).resolves.toMatchObject({ id: 4 });
    const [query] = db.fake.queries;
    expect(query.bindings[0]).toBe('CM-PL000001');
    expect(query.sql).toContain('"deleted_at" is null');
  });

  it('returns undefined when no driver holds the number', async () => {
    await expect(driverModel.findByPermitNumber('CM-PL-999999')).resolves.toBeUndefined();
  });
});

describe('findAll — véhicule actuel de chaque chauffeur', () => {
  it('names the active vehicle of each driver (type and status: can it leave?), sorted by name, without deleted drivers', async () => {
    const row = { id: 4, first_name: 'Jean', last_name: 'Mbarga', vehicle_id: 7, vehicle_plate: 'TRSRLT0018', vehicle_type: 'TRACTEUR_SEMI', vehicle_status: 'disponible' };
    db.fake.when(/from "drivers"/, [row]);

    const drivers = await driverModel.findAll();

    expect(drivers).toEqual([
      { ...row, full_name: 'Jean Mbarga', permit_status: 'none', permit_days_left: null, status: 'actif', status_reason: null, status_auto: false },
    ]);
    const [query] = db.fake.queries;
    expect(query.sql).toBe(
      'select "d".*, "v"."id" as "vehicle_id", "v"."plate_number" as "vehicle_plate", "v"."type" as "vehicle_type", "v"."status" as "vehicle_status" from "drivers" as "d" ' +
        'left join "vehicles" as "v" on "v"."driver_id" = "d"."id" and "v"."deleted_at" is null ' +
        'where "d"."deleted_at" is null ' +
        'order by "d"."last_name" asc, "d"."first_name" asc, "d"."id" asc'
    );
  });
});

describe('findPage', () => {
  const ROW = {
    ...DRIVER,
    vehicle_id: 7,
    vehicle_plate: 'TRSRLT0018',
    vehicle_type: 'TRACTEUR',
    vehicle_status: 'disponible',
    missions_count: '3',
    last_mission_at: '2026-10-10T08:00:00.000Z',
    has_movements: true,
  };

  it('paginates with 10 rows by default and nests the vehicle', async () => {
    db.fake.when(COUNT, [{ count: '23' }]).when(/^select "d"\.\*/, [ROW]);

    const result = await driverModel.findPage();

    expect(result.pagination).toEqual({ page: 1, limit: 10, total: 23, totalPages: 3 });
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
      id: 4,
      full_name: 'Jean Mbarga',
      phone: '+237699001122',
      vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR', status: 'disponible' },
      missions_count: 3,
      has_movements: true,
      permit_status: 'valid',
    });
    expect(result.data[0]).not.toHaveProperty('vehicle_id');
    expect(result.data[0]).not.toHaveProperty('vehicle_plate');
    const data = db.fake.find(/^select "d"\.\*/)[0];
    expect(data.sql).toContain('"d"."deleted_at" is null');
    expect(data.sql).toContain('order by "d"."last_name" asc, "d"."first_name" asc, "d"."id" asc limit $');
    // Première page : knex n'écrit pas « offset 0 ».
    expect(data.bindings.at(-1)).toBe(10);
  });

  it('has no vehicle for a driver without one', async () => {
    db.fake.when(COUNT, [{ count: '1' }]).when(/^select "d"\.\*/, [{ ...ROW, vehicle_id: null, vehicle_plate: null, vehicle_type: null, vehicle_status: null }]);

    const { data } = await driverModel.findPage();

    expect(data[0].vehicle).toBeNull();
  });

  it('returns no pages for an empty result', async () => {
    db.fake.when(COUNT, [{ count: '0' }]);

    await expect(driverModel.findPage({ page: 1 })).resolves.toEqual({
      data: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
    });
  });

  it('applies page and limit (100 at most)', async () => {
    db.fake.when(COUNT, [{ count: '500' }]);

    const { pagination } = await driverModel.findPage({ page: '3', limit: '1000' });

    expect(pagination).toMatchObject({ page: 3, limit: 100, totalPages: 5 });
    expect(db.fake.find(/^select "d"\.\*/)[0].bindings.slice(-2)).toEqual([100, 200]);
  });

  it('filters by status, category and vehicle presence in both the count and the page', async () => {
    db.fake.when(COUNT, [{ count: '1' }]);

    await driverModel.findPage({ status: 'actif', permit_category: 'C', has_vehicle: false });

    [db.fake.find(COUNT)[0], db.fake.find(/^select "d"\.\*/)[0]].forEach((query) => {
      // En service : statut posé « actif » ET permis non échu (le jour de l'échéance compte encore).
      expect(query.sql).toMatch(/"d"\."status" = \$\d+ and \("d"\."permit_expiry" is null or "d"\."permit_expiry" >= \$\d+\)/);
      expect(query.sql).toContain('"d"."permit_category" = $');
      expect(query.sql).toContain('"v"."id" is null');
      expect(query.bindings).toEqual(expect.arrayContaining(['actif', '2026-10-14', 'C']));
    });
  });

  it('counts a driver whose permit expired among the drivers out of service', async () => {
    db.fake.when(COUNT, [{ count: '1' }]);

    await driverModel.findPage({ status: 'inactif' });

    const count = db.fake.find(COUNT)[0];
    expect(count.sql).toMatch(/\("d"\."status" = \$1 or "d"\."permit_expiry" < \$2\)/);
    expect(count.bindings.slice(0, 2)).toEqual(['inactif', '2026-10-14']);
  });

  it.each([
    ['conge', /"d"\."status" = \$1 and "d"\."status_reason" = \$2/, ['inactif', 'conge']],
    ['permis_expire', /"d"\."status" = \$1 and "d"\."permit_expiry" < \$2/, ['actif', '2026-10-14']],
  ])('filters the reason %s', async (status_reason, sql, bindings) => {
    db.fake.when(COUNT, [{ count: '1' }]);

    await driverModel.findPage({ status_reason });

    const count = db.fake.find(COUNT)[0];
    expect(count.sql).toMatch(sql);
    expect(count.bindings.slice(0, 2)).toEqual(bindings);
  });

  it('returns the effective status of each driver', async () => {
    db.fake.when(COUNT, [{ count: '2' }]).when(/^select "d"\.\*/, [
      { ...ROW, permit_expiry: '2026-10-01' },
      { ...ROW, id: 5, status: 'inactif', status_reason: 'accident', status_until: '2026-11-01' },
    ]);

    const { data } = await driverModel.findPage({ page: 1 });

    expect(data[0]).toMatchObject({ status: 'inactif', status_reason: 'permis_expire', status_auto: true });
    expect(data[1]).toMatchObject({ status: 'inactif', status_reason: 'accident', status_auto: false, status_until: '2026-11-01' });
  });

  it('filters drivers that have a vehicle', async () => {
    db.fake.when(COUNT, [{ count: '1' }]);

    await driverModel.findPage({ has_vehicle: true });

    expect(db.fake.find(COUNT)[0].sql).toContain('"v"."id" is not null');
  });

  it.each([
    ['expired', /"d"\."permit_expiry" < \$1/, ['2026-10-14']],
    ['expiring', /"d"\."permit_expiry" between \$1 and \$2/, ['2026-10-14', '2026-11-13']],
    ['valid', /"d"\."permit_expiry" > \$1/, ['2026-11-13']],
    ['none', /"d"\."permit_expiry" is null/, []],
  ])('filters the permit state %s from the Douala date', async (permit_status, sql, bindings) => {
    db.fake.when(COUNT, [{ count: '1' }]);

    await driverModel.findPage({ permit_status });

    const count = db.fake.find(COUNT)[0];
    expect(count.sql).toMatch(sql);
    // Le dernier paramètre est le « limit 1 » du décompte.
    expect(count.bindings.slice(0, -1)).toEqual(bindings);
  });

  describe('search', () => {
    const countQuery = () => db.fake.find(COUNT)[0];

    it('looks in first name, last name, email and permit number (case-insensitive)', async () => {
      db.fake.when(COUNT, [{ count: '0' }]);

      await driverModel.findPage({ search: ' mbarga ' });

      expect(countQuery().sql).toMatch(/"d"\."first_name" ilike \$1 or "d"\."last_name" ilike \$2 or "d"\."email" ilike \$3 or "d"\."permit_number" ilike \$4/);
      expect(countQuery().bindings.slice(0, 4)).toEqual(['%mbarga%', '%mbarga%', '%mbarga%', '%MBARGA%']);
    });

    it('also searches the full name, in both orders, when the text has a space', async () => {
      db.fake.when(COUNT, [{ count: '0' }]);

      await driverModel.findPage({ search: 'jean mbarga' });

      expect(countQuery().sql).toContain("concat_ws(' ', d.first_name, d.last_name) ILIKE");
      expect(countQuery().sql).toContain("concat_ws(' ', d.last_name, d.first_name) ILIKE");
    });

    it('finds a phone number by its digits', async () => {
      db.fake.when(COUNT, [{ count: '0' }]);

      await driverModel.findPage({ search: '699 00' });

      expect(countQuery().sql).toContain('"d"."phone" ilike');
      expect(countQuery().bindings).toContain('%69900%');
    });

    it('ignores fewer than 3 digits for the phone', async () => {
      db.fake.when(COUNT, [{ count: '0' }]);

      await driverModel.findPage({ search: 'a1' });

      expect(countQuery().sql).not.toContain('"d"."phone"');
    });

    it('escapes LIKE wildcards so « _ » or « % » do not match every driver', async () => {
      db.fake.when(COUNT, [{ count: '0' }]);

      await driverModel.findPage({ search: '_%' });

      expect(countQuery().bindings.slice(0, 3)).toEqual(['%\\_\\%%', '%\\_\\%%', '%\\_\\%%']);
      // Aucun caractère alphanumérique : pas de recherche dans le permis.
      expect(countQuery().sql).not.toContain('"d"."permit_number"');
    });

    it('does not search the permit for a text made only of dashes', async () => {
      db.fake.when(COUNT, [{ count: '0' }]);

      await driverModel.findPage({ search: '--' });

      expect(countQuery().sql).not.toContain('"d"."permit_number"');
    });

    it('ignores a blank search', async () => {
      db.fake.when(COUNT, [{ count: '0' }]);

      await driverModel.findPage({ search: '   ' });

      expect(countQuery().sql).not.toContain('ilike');
    });
  });
});

describe('findById', () => {
  const ROW = {
    ...DRIVER,
    vehicle_id: 7,
    vehicle_plate: 'TRSRLT0018',
    vehicle_type: 'TRACTEUR',
    vehicle_status: 'en_mission',
    missions_count: 2,
    last_mission_at: '2026-10-10T08:00:00.000Z',
    has_movements: true,
  };
  const MISSION = {
    id: 31,
    movement_type: 'sortie_port',
    movement_datetime: '2026-10-10T08:00:00.000Z',
    cancelled_at: null,
    cancel_reason: null,
    container_id: 5,
    container_number: 'MSKU1234567',
    container_type: '40HC',
    container_state: 'en_transit',
    booking_id: 3,
    booking_number: 'BKG-2026-0003',
    booking_deleted_at: null,
    client_id: 2,
    client_name: 'Transit SA',
    vehicle_id: 7,
    vehicle_plate: 'TRSRLT0018',
    recorded_by_name: 'Admin',
  };

  it('returns null for a missing or deleted driver', async () => {
    await expect(driverModel.findById(99)).resolves.toBeNull();
    expect(db.fake.find(/^select "d"\.\*/)[0].sql).toContain('"d"."deleted_at" is null');
  });

  it('returns the driver with vehicle, permit state, counters and recent missions', async () => {
    db.fake.when(/^select "d"\.\*/, [ROW]).when(/^select "m"\."id"/, [MISSION]);

    const driver = await driverModel.findById(4);

    expect(driver).toMatchObject({
      id: 4,
      full_name: 'Jean Mbarga',
      phone: '+237699001122',
      permit_status: 'valid',
      permit_days_left: 259,
      vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR', status: 'en_mission' },
      missions_count: 2,
      has_movements: true,
    });
    expect(driver.recent_missions).toEqual([
      {
        id: 31,
        movement_type: 'sortie_port',
        movement_datetime: '2026-10-10T08:00:00.000Z',
        is_cancelled: false,
        cancelled_at: null,
        cancel_reason: null,
        container: { id: 5, container_number: 'MSKU1234567', type: '40HC', state: 'en_transit' },
        booking: { id: 3, booking_number: 'BKG-2026-0003', is_deleted: false },
        client: { id: 2, name: 'Transit SA' },
        vehicle: { id: 7, plate_number: 'TRSRLT0018' },
        recorded_by: 'Admin',
      },
    ]);
  });

  it('names who put the driver out of service, never selecting user secrets', async () => {
    db.fake.when(/^select "d"\.\*/, [{ ...ROW, status: 'inactif', status_reason: 'conge', status_changed_by: 12, status_changed_by_name: 'Bruno Sup' }]);

    const driver = await driverModel.findById(4);

    expect(driver).toMatchObject({ status: 'inactif', status_reason: 'conge', status_changed_by_name: 'Bruno Sup' });
    const { sql } = db.fake.find(/^select "d"\.\*/)[0];
    expect(sql).toContain('left join "users" as "su" on "su"."id" = "d"."status_changed_by"');
    expect(sql).toContain('"su"."full_name" as "status_changed_by_name"');
    expect(sql).not.toMatch(/"su"\.\*|password/);
  });

  it('limits recent missions to 5, newest first, and never selects user secrets', async () => {
    db.fake.when(/^select "d"\.\*/, [ROW]);

    await driverModel.findById(4);

    const missions = db.fake.find(/^select "m"\."id"/)[0];
    expect(missions.sql).toContain('order by "m"."movement_datetime" desc, "m"."id" desc limit $2');
    expect(missions.bindings).toEqual([4, 5]);
    expect(missions.sql).not.toMatch(/"u"\.\*|password/);
  });

  it('names a mission without vehicle, booking or client as null', async () => {
    db.fake
      .when(/^select "d"\.\*/, [ROW])
      .when(/^select "m"\."id"/, [{ ...MISSION, vehicle_id: null, booking_id: null, client_id: null, recorded_by_name: null }]);

    const [mission] = (await driverModel.findById(4)).recent_missions;

    expect(mission).toMatchObject({ vehicle: null, booking: null, client: null, recorded_by: null });
  });
});

describe('getMissions', () => {
  it('returns null for a missing driver', async () => {
    await expect(driverModel.getMissions(99)).resolves.toBeNull();
  });

  it('paginates the history of the driver', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(COUNT, [{ count: '12' }]).when(/^select "m"\."id"/, []);

    const result = await driverModel.getMissions(4, { page: 2, limit: 5 });

    expect(result.pagination).toEqual({ page: 2, limit: 5, total: 12, totalPages: 3 });
    const query = db.fake.find(/^select "m"\."id"/)[0];
    expect(query.sql).toContain('"m"."driver_id" = $1');
    expect(query.bindings).toEqual([4, 5, 5]);
  });
});

describe('getStats', () => {
  const TOTALS = { total: 30, active: 27, inactive: 3, expired_permits: 2, expiring_permits: 4, without_permit: 1, with_vehicle: 20 };

  it('counts drivers and permit alerts from the Douala date', async () => {
    db.fake
      .when(/^select count\(\*\)::int AS total/, [TOTALS])
      .when(/group by "permit_category"/, [
        { permit_category: 'B', count: 7 },
        { permit_category: 'C', count: 9 },
        { permit_category: 'D', count: 10 },
        { permit_category: 'E', count: 2 },
        { permit_category: null, count: 2 },
      ]);

    db.fake.when(/AS reason/, [
      { reason: 'conge', count: 1 },
      { reason: 'permis_expire', count: 2 },
    ]);

    const stats = await driverModel.getStats();

    expect(stats).toEqual({
      total: 30,
      active: 27,
      inactive: 3,
      by_reason: { conge: 1, suspension: 0, mise_a_pied: 0, indisponibilite: 0, accident: 0, autre: 0, permis_expire: 2 },
      expired_permits: 2,
      expiring_permits: 4,
      without_permit: 1,
      with_vehicle: 20,
      without_vehicle: 10,
      by_category: { A: 0, B: 7, C: 9, D: 10, E: 2, none: 2 },
      expiring_days: 30,
      as_of: '2026-10-14',
    });
    const totals = db.fake.find(/^select count\(\*\)::int AS total/)[0];
    expect(totals.sql).toContain('"d"."deleted_at" is null');
  });

  it('counts the effective status: an expired permit puts the driver out of service', async () => {
    db.fake.when(/^select count\(\*\)::int AS total/, [TOTALS]);

    await driverModel.getStats();

    const { sql, bindings } = db.fake.find(/^select count\(\*\)::int AS total/)[0];
    expect(sql).toContain("count(*) FILTER (WHERE d.status = 'actif' AND (d.permit_expiry IS NULL OR d.permit_expiry >= $1))::int AS active");
    expect(sql).toContain("count(*) FILTER (WHERE d.status = 'inactif' OR d.permit_expiry < $2)::int AS inactive");
    // Tout permis échu compte, même celui d'un chauffeur déjà hors service pour un autre motif.
    expect(sql).toContain('count(*) FILTER (WHERE d.permit_expiry < $3)::int AS expired_permits');
    expect(sql).toContain("d.status = 'actif' AND d.permit_expiry BETWEEN $4 AND $5");
    expect(bindings.slice(0, 5)).toEqual(['2026-10-14', '2026-10-14', '2026-10-14', '2026-10-14', '2026-11-13']);
  });

  it('breaks the drivers out of service down by reason, the expired permit for those not stopped by hand', async () => {
    db.fake.when(/^select count\(\*\)::int AS total/, [TOTALS]);

    await driverModel.getStats();

    const { sql, bindings } = db.fake.find(/AS reason/)[0];
    expect(sql).toContain("CASE WHEN status = 'inactif' THEN status_reason ELSE 'permis_expire' END AS reason");
    expect(sql).toMatch(/"deleted_at" is null and \("status" = \$1 or "permit_expiry" < \$2\) group by 1/);
    expect(bindings).toEqual(['inactif', '2026-10-14']);
  });

  it('returns zeros for an empty fleet (never NaN)', async () => {
    db.fake.when(/^select count\(\*\)::int AS total/, [{ total: 0, active: 0, inactive: 0, expired_permits: 0, expiring_permits: 0, without_permit: 0, with_vehicle: 0 }]);

    const stats = await driverModel.getStats();

    expect(stats).toMatchObject({
      total: 0,
      without_vehicle: 0,
      by_category: { A: 0, B: 0, C: 0, D: 0, E: 0, none: 0 },
      by_reason: { conge: 0, permis_expire: 0 },
    });
  });
});

describe('permit alerts', () => {
  const ALERT = { ...DRIVER, permit_expiry: '2026-10-30', vehicle_id: null, vehicle_plate: null, vehicle_type: null, vehicle_status: null };

  it('lists the permits expiring within 30 days by default, closest first, for active drivers', async () => {
    db.fake.when(/order by "d"\."permit_expiry" asc/, [ALERT]);

    const drivers = await driverModel.getExpiringPermits();

    expect(drivers).toEqual([expect.objectContaining({ id: 4, permit_status: 'expiring', permit_days_left: 16, vehicle: null })]);
    const query = db.fake.queries[0];
    expect(query.sql).toContain('"d"."status" = $1');
    expect(query.sql).toContain('"d"."permit_expiry" is not null');
    expect(query.sql).toContain('"d"."permit_expiry" between $2 and $3');
    expect(query.sql).toContain('order by "d"."permit_expiry" asc, "d"."last_name" asc, "d"."id" asc');
    expect(query.bindings).toEqual(['actif', '2026-10-14', '2026-11-13']);
  });

  it('accepts another delay', async () => {
    await driverModel.getExpiringPermits(90);

    expect(db.fake.queries[0].bindings).toEqual(['actif', '2026-10-14', '2027-01-12']);
  });

  it.each([0, -3, 366, 1.5, 'abc', NaN])('refuses the delay %p (400)', async (days) => {
    await expect(driverModel.getExpiringPermits(days)).rejects.toMatchObject({
      status: 400,
      message: 'Le délai doit être un nombre entier de jours compris entre 1 et 365.',
    });
    expect(db.fake.queries).toHaveLength(0);
  });

  it('lists the expired permits of active drivers, the oldest first', async () => {
    db.fake.when(/order by "d"\."permit_expiry" asc/, [{ ...ALERT, permit_expiry: '2026-09-01' }]);

    const drivers = await driverModel.getExpiredPermits();

    expect(drivers[0]).toMatchObject({ permit_status: 'expired', permit_days_left: -43 });
    const query = db.fake.queries[0];
    expect(query.sql).toContain('"d"."permit_expiry" < $2');
    expect(query.bindings).toEqual(['actif', '2026-10-14']);
  });
});

describe('remove', () => {
  it('returns null for a missing driver', async () => {
    await expect(driverModel.remove(99)).resolves.toBeNull();
    expect(db.fake.sql().at(-1)).toBe('COMMIT;');
  });

  it('refuses a driver who drives a vehicle (409) and rolls back', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(DRIVER_VEHICLE, [{ id: 7, plate_number: 'TRSRLT0018' }]);

    await expect(driverModel.remove(4)).rejects.toMatchObject({
      status: 409,
      message: "Impossible de supprimer Jean Mbarga : il conduit le véhicule TRSRLT0018. Retirez-le d'abord de ce véhicule.",
    });
    expect(db.fake.find(UPDATE)).toHaveLength(0);
    expect(db.fake.sql().at(-1)).toBe('ROLLBACK');
  });

  it('refuses a driver with movements, even cancelled ones (409)', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(MOVEMENTS_COUNT, [{ movements: '3' }]);

    await expect(driverModel.remove(4)).rejects.toMatchObject({
      status: 409,
      message: "Impossible de supprimer Jean Mbarga : il figure dans 3 mouvement(s) de conteneur, dont l'historique doit être conservé.",
    });
    expect(db.fake.find(UPDATE)).toHaveLength(0);
    // Tous les mouvements comptent, annulés compris.
    expect(db.fake.find(MOVEMENTS_COUNT)[0].sql).not.toContain('cancelled_at');
  });

  it('soft-deletes a free driver without history, locking its row', async () => {
    db.fake
      .when(SELECT_ACTIVE, [DRIVER])
      .when(MOVEMENTS_COUNT, [{ movements: '0' }])
      .when(UPDATE, [{ ...DRIVER, deleted_at: '2026-10-14T10:00:00.000Z' }]);

    const deleted = await driverModel.remove(4);

    expect(deleted).toMatchObject({ id: 4, deleted_at: '2026-10-14T10:00:00.000Z' });
    expect(db.fake.find(SELECT_ACTIVE)[0].sql).toMatch(/for update$/);
    expect(db.fake.find(UPDATE)[0].sql).toMatch(/^update "drivers" set "deleted_at" = CURRENT_TIMESTAMP where "id" = \$1 and "deleted_at" is null/);
    expect(db.fake.sql()[0]).toBe('BEGIN;');
    expect(db.fake.sql().at(-1)).toBe('COMMIT;');
  });

  it('never deletes the row for real', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(MOVEMENTS_COUNT, [{ movements: '0' }]).when(UPDATE, [DRIVER]);

    await driverModel.remove(4);

    expect(db.fake.sql().some((sql) => /^delete from/.test(sql))).toBe(false);
  });

  it('uses the transaction of the caller (audit log) when given', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(MOVEMENTS_COUNT, [{ movements: '0' }]).when(UPDATE, [DRIVER]);

    await db.transaction((trx) => driverModel.remove(4, trx));

    expect(db.fake.sql().filter((sql) => sql === 'BEGIN;')).toHaveLength(1);
  });
});

describe('assignVehicle', () => {
  it('returns null for a missing driver, before touching any vehicle', async () => {
    await expect(driverModel.assignVehicle(99, 7)).resolves.toBeNull();
    expect(db.fake.find(SELECT_VEHICLE)).toHaveLength(0);
    expect(db.fake.sql().at(-1)).toBe('COMMIT;');
  });

  it('refuses an unknown or deleted vehicle (404) and rolls back', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]);

    await expect(driverModel.assignVehicle(4, 99)).rejects.toMatchObject({ status: 404, message: "Le véhicule #99 n'existe pas." });
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
    expect(db.fake.sql().at(-1)).toBe('ROLLBACK');
    expect(db.fake.find(SELECT_VEHICLE)[0].sql).toContain('"deleted_at" is null');
  });

  it('refuses a lone former trailer (409): it is attached to its tractor, not driven', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(SELECT_VEHICLE, [{ ...VEHICLE, type: 'REMORQUE' }]);

    await expect(driverModel.assignVehicle(4, 7)).rejects.toMatchObject({
      status: 409,
      message: 'Une remorque seule (ancien type) ne reçoit pas de chauffeur : rattachez-la au tracteur qui la tire.',
    });
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('refuses a driver out of service (409), naming the reason', async () => {
    db.fake.when(SELECT_ACTIVE, [{ ...DRIVER, status: 'inactif', status_reason: 'suspension' }]).when(SELECT_VEHICLE, [VEHICLE]);

    await expect(driverModel.assignVehicle(4, 7)).rejects.toMatchObject({
      status: 409,
      message: 'Jean Mbarga est hors service (Suspension) : remettez-le en service avant de lui affecter un véhicule.',
    });
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('refuses a driver whose permit has expired (409)', async () => {
    db.fake.when(SELECT_ACTIVE, [{ ...DRIVER, permit_expiry: '2026-10-13' }]).when(SELECT_VEHICLE, [VEHICLE]);

    await expect(driverModel.assignVehicle(4, 7)).rejects.toMatchObject({
      status: 409,
      message: "Le permis de Jean Mbarga a expiré le 13/10/2026 : ce chauffeur est hors service jusqu'au renouvellement du permis.",
    });
  });

  it('refuses a permit category that does not allow the vehicle (409)', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(SELECT_VEHICLE, [{ ...VEHICLE, type: 'TRACTEUR_SEMI' }]);

    await expect(driverModel.assignVehicle(4, 7)).rejects.toMatchObject({
      status: 409,
      message: 'Le permis de Jean Mbarga (catégorie C) ne permet pas de conduire un tracteur + semi-remorque : catégorie E exigée.',
    });
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('refuses a vehicle already assigned to this driver (409)', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(SELECT_VEHICLE, [{ ...VEHICLE, driver_id: 4 }]);

    await expect(driverModel.assignVehicle(4, 7)).rejects.toMatchObject({
      status: 409,
      message: 'Jean Mbarga est déjà affecté au véhicule TRSRLT0018.',
    });
  });

  it('refuses a vehicle already driven by another driver (409), naming them', async () => {
    db.fake
      .when(SELECT_ACTIVE, [DRIVER])
      .when(SELECT_VEHICLE, [{ ...VEHICLE, driver_id: 9 }])
      .when(SELECT_OTHER_DRIVER, [{ id: 9, first_name: 'Paul', last_name: 'Essomba' }]);

    await expect(driverModel.assignVehicle(4, 7)).rejects.toMatchObject({
      status: 409,
      message:
        "Le véhicule TRSRLT0018 est déjà conduit par Paul Essomba. Retirez-le du véhicule avant d'y affecter un autre chauffeur.",
    });
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('refuses a driver who already drives another vehicle (409)', async () => {
    db.fake
      .when(SELECT_ACTIVE, [DRIVER])
      .when(SELECT_VEHICLE, [VEHICLE])
      .when(DRIVER_VEHICLE, [{ id: 3, plate_number: 'CMSRLT0001', type: 'CAMION', status: 'disponible' }]);

    await expect(driverModel.assignVehicle(4, 7)).rejects.toMatchObject({
      status: 409,
      message: "Jean Mbarga conduit déjà le véhicule CMSRLT0001. Retirez-le de ce véhicule avant de l'affecter ici.",
    });
    const busy = db.fake.find(DRIVER_VEHICLE)[0];
    expect(busy.sql).toMatch(/not "id" = \$2/);
    expect(busy.bindings.slice(0, 2)).toEqual([4, 7]);
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('assigns the vehicle in a transaction, locking the vehicle then the driver', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(SELECT_VEHICLE, [VEHICLE]);

    const driver = await driverModel.assignVehicle(4, 7);

    expect(driver).toMatchObject({
      id: 4,
      full_name: 'Jean Mbarga',
      vehicle: { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR', status: 'disponible' },
      previous_vehicle: null,
    });
    const sql = db.fake.sql();
    const vehicleLock = sql.findIndex((statement) => SELECT_VEHICLE.test(statement) && /for update$/.test(statement));
    const driverLock = sql.findIndex((statement) => SELECT_ACTIVE.test(statement) && /for update$/.test(statement));
    expect(vehicleLock).toBeGreaterThan(-1);
    expect(driverLock).toBeGreaterThan(vehicleLock);
    const update = db.fake.find(UPDATE_VEHICLE)[0];
    expect(update.sql).toMatch(/^update "vehicles" set "driver_id" = \$1 where "id" = \$2 and "deleted_at" is null/);
    expect(update.bindings).toEqual([4, 7]);
    expect(sql[0]).toBe('BEGIN;');
    expect(sql.at(-1)).toBe('COMMIT;');
  });

  it('assigns a vehicle on a mission that has no driver', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(SELECT_VEHICLE, [{ ...VEHICLE, status: 'en_mission' }]);

    await expect(driverModel.assignVehicle(4, 7)).resolves.toMatchObject({ vehicle: { status: 'en_mission' } });
  });

  it('translates a concurrent assignment caught by the database into a 409', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(SELECT_VEHICLE, [VEHICLE]).when(UPDATE_VEHICLE, () => {
      throw pgError('23505', 'vehicles_driver_active_unique');
    });

    await expect(driverModel.assignVehicle(4, 7)).rejects.toMatchObject({
      status: 409,
      message: "Ce chauffeur vient d'être affecté à un autre véhicule. Actualisez la page puis réessayez.",
    });
    expect(db.fake.sql().at(-1)).toBe('ROLLBACK');
  });

  it('uses the transaction of the caller (audit log) when given', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(SELECT_VEHICLE, [VEHICLE]);

    await db.transaction((trx) => driverModel.assignVehicle(4, 7, trx));

    expect(db.fake.sql().filter((sql) => sql === 'BEGIN;')).toHaveLength(1);
  });
});

describe('unassignVehicle', () => {
  const CURRENT = { id: 7, plate_number: 'TRSRLT0018', type: 'TRACTEUR', status: 'disponible' };

  it('returns null for a missing driver', async () => {
    await expect(driverModel.unassignVehicle(99)).resolves.toBeNull();
  });

  it('refuses a driver without vehicle (409)', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]);

    await expect(driverModel.unassignVehicle(4)).rejects.toMatchObject({
      status: 409,
      message: "Jean Mbarga n'a aucun véhicule affecté.",
    });
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('refuses to remove the driver of a vehicle on a mission (409)', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(DRIVER_VEHICLE, [{ ...CURRENT, status: 'en_mission' }]);

    await expect(driverModel.unassignVehicle(4)).rejects.toMatchObject({
      status: 409,
      message: 'Le véhicule TRSRLT0018 est en mission : son chauffeur ne peut pas être retiré avant la fin de la mission.',
    });
    expect(db.fake.find(UPDATE_VEHICLE)).toHaveLength(0);
  });

  it('clears vehicles.driver_id in a transaction, locking the vehicle', async () => {
    db.fake.when(SELECT_ACTIVE, [DRIVER]).when(DRIVER_VEHICLE, [CURRENT]);

    const driver = await driverModel.unassignVehicle(4);

    expect(driver).toMatchObject({ id: 4, vehicle: null, previous_vehicle: { id: 7, plate_number: 'TRSRLT0018' } });
    expect(db.fake.find(DRIVER_VEHICLE)[0].sql).toMatch(/for update$/);
    const update = db.fake.find(UPDATE_VEHICLE)[0];
    expect(update.sql).toMatch(/^update "vehicles" set "driver_id" = \$1 where "id" = \$2 and "deleted_at" is null/);
    expect(update.bindings).toEqual([null, 7]);
    expect(db.fake.sql()[0]).toBe('BEGIN;');
    expect(db.fake.sql().at(-1)).toBe('COMMIT;');
  });
});
