// Pilotage opérationnel : le SQL vérifié est celui qui partirait en base (faux client Knex).
// Ces tests fixent les garanties (mouvements annulés exclus, jours de Douala, listes bornées avec
// leur nombre réel) ; les résultats ont aussi été recoupés en lecture seule sur la vraie base.
jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const model = require('../dashboardOperationsModel');

const PERIOD = { date_from: '2026-09-25', date_to: '2026-10-24' };
const DOUALA_START = /\(\$\d+::date\)::timestamp AT TIME ZONE 'Africa\/Douala'/;

afterEach(() => {
  db.fake.reset();
});

const lastQuery = () => db.fake.queries.at(-1);
// Client effectif d'un conteneur, comme la liste des conteneurs : le sien, sinon celui de son booking.
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const effectiveClient = (alias) =>
  new RegExp(escapeRegExp(`COALESCE("${alias}"."client_id", (SELECT "eb"."client_id" FROM bookings AS "eb" WHERE "eb"."id" = "${alias}"."booking_id"))`));

describe('movementTotals', () => {
  it('counts active arrivals and exits of the period, and the cancellations made during it, in one query', async () => {
    db.fake.when(/from "container_movements"/, [{ entrees: '12', sorties: 4, annulations: '1' }]);

    expect(await model.movementTotals(PERIOD)).toEqual({ entrees: 12, sorties: 4, annulations: 1 });
    const { sql, bindings } = lastQuery();
    expect(sql).toMatch(/movement_type = 'IN' AND cancelled_at IS NULL/);
    expect(sql).toMatch(/movement_type = 'OUT' AND cancelled_at IS NULL/);
    expect(sql).toMatch(DOUALA_START);
    expect(bindings).toContain('2026-09-25');
    expect(bindings).toContain('2026-10-24');
    expect(db.fake.queries).toHaveLength(1);
  });

  it('returns zeros when nothing happened', async () => {
    expect(await model.movementTotals(PERIOD)).toEqual({ entrees: 0, sorties: 0, annulations: 0 });
  });
});

describe('movementSeries', () => {
  it.each(['day', 'week', 'month'])('groups active movements by %s in Douala time', async (unit) => {
    db.fake.when(/from "container_movements"/, [{ bucket: '2026-10-19', movement_type: 'IN', count: '3' }]);

    expect(await model.movementSeries(PERIOD, unit)).toEqual([{ bucket: '2026-10-19', movement_type: 'IN', count: 3 }]);
    const { sql } = lastQuery();
    expect(sql).toContain(`date_trunc('${unit}', "movement_datetime" AT TIME ZONE 'Africa/Douala')`);
    expect(sql).toMatch(/"cancelled_at" is null/);
  });

  it('refuses an unknown step (never interpolated into the SQL)', async () => {
    await expect(model.movementSeries(PERIOD, "day'); drop table x; --")).rejects.toThrow();
    expect(db.fake.queries).toHaveLength(0);
  });
});

describe('countBookingsClosed', () => {
  it('dates a closure by the last active exit of the booking containers, with the shared status rule', async () => {
    db.fake.when(/from \(select/, [{ count: '5' }]);

    expect(await model.countBookingsClosed(PERIOD)).toBe(5);
    const { sql } = lastQuery();
    expect(sql).toMatch(/= 'cloture'/);
    expect(sql).toMatch(/max\("m"\."movement_datetime"\)/);
    expect(sql).toMatch(/"m"\."movement_type" = \$1/);
    expect(sql).toMatch(/"m"\."cancelled_at" is null/);
    expect(sql).toMatch(/"b"\."deleted_at" is null/);
    expect(sql).toMatch(DOUALA_START);
    expect(lastQuery().bindings[0]).toBe('OUT');
  });
});

describe('yard', () => {
  it('yardBreakdown measures the containers whose last movement is an arrival, from their first active arrival', async () => {
    db.fake.when(/from "containers"/, [{ type: '40HC', state: 'PLEIN', count: '7', total_days: '70.5', max_days: '30.2' }]);

    expect(await model.yardBreakdown()).toEqual([{ type: '40HC', state: 'PLEIN', count: 7, total_days: 70.5, max_days: 30.2 }]);
    const { sql } = lastQuery();
    expect(sql).toMatch(/"x"\."last_movement_type" = \$\d/);
    expect(sql).toMatch(/order by "m"\."seq" asc limit 1/i);
    expect(sql).toMatch(/group by "x"\."type", "x"\."state"/);
  });

  it('oldestOnYard lists the longest stays first, with client and booking', async () => {
    db.fake.when(/from "containers"/, [
      { id: 4, container_number: 'MSCU1234565', type: '20FT', state: 'VIDE', client_id: 2, client_name: 'ALPHA', booking_id: 9, booking_number: 'BK1', first_in: '2026-01-02T08:00:00.000Z' },
    ]);

    const rows = await model.oldestOnYard(5);
    expect(rows[0]).toMatchObject({ id: 4, container_number: 'MSCU1234565', client_name: 'ALPHA', booking_number: 'BK1' });
    const { sql, bindings } = lastQuery();
    expect(sql).toMatch(new RegExp(`left join "clients" as "c" on "c"\\."id" = ${effectiveClient('x').source}`));
    expect(sql).toMatch(/order by "first_in" asc nulls last, "x"\."id" asc/);
    expect(bindings.at(-1)).toBe(5);
  });

  it('exitDwell aggregates the stays ended during the period and counts the reconstructed ones', async () => {
    db.fake.when(/with "stays"/, [{ count: '3', avg_minutes: '2880.4', median_minutes: '1440', reconstructed: '3' }]);

    expect(await model.exitDwell(PERIOD)).toEqual({ count: 3, avg_minutes: 2880, median_minutes: 1440, reconstructed: 3 });
    const { sql } = lastQuery();
    expect(sql).toMatch(/percentile_cont\(0\.5\)/);
    expect(sql).toMatch(/"source" = 'migration'/);
    expect(sql).toMatch(/GREATEST\(0/);
  });

  it('exitDwell gives null averages when no container left', async () => {
    db.fake.when(/with "stays"/, [{ count: 0, avg_minutes: null, median_minutes: null, reconstructed: 0 }]);
    expect(await model.exitDwell(PERIOD)).toEqual({ count: 0, avg_minutes: null, median_minutes: null, reconstructed: 0 });
  });
});

describe('clients', () => {
  it('countActiveClients counts distinct clients with an active movement in the period', async () => {
    db.fake.when(/from "container_movements"/, [{ count: '9' }]);

    expect(await model.countActiveClients(PERIOD)).toBe(9);
    const { sql } = lastQuery();
    expect(sql).toMatch(new RegExp(`count\\(distinct ${effectiveClient('x').source}\\)`));
    expect(sql).toMatch(/"m"\."cancelled_at" is null/);
  });

  it('topClients ranks by movements of the period and adds their yard and booking situation', async () => {
    db.fake.when(/from "clients"/, [
      { id: 3, name: 'ALPHA', type: 'imp_exp', entrees: '4', sorties: '2', sur_parc: '6', bookings_actifs: '2', bookings_retard: '1' },
    ]);

    expect(await model.topClients(PERIOD, 5)).toEqual([
      { id: 3, name: 'ALPHA', type: 'imp_exp', entrees: 4, sorties: 2, sur_parc: 6, bookings_actifs: 2, bookings_retard: 1 },
    ]);
    const { sql } = lastQuery();
    expect(sql).toMatch(/= 'retard'/);
    expect(sql).toMatch(/limit \$\d/);
    // Activité et parc rattachés au client effectif, comme le filtre « client » de la liste des conteneurs.
    expect(sql).toMatch(effectiveClient('x'));
    expect(sql).toMatch(new RegExp(`${effectiveClient('y').source} = "c"\\."id"`));
  });
});

describe('alert sources', () => {
  const ROW = { id: 1, total: '23' };

  it.each([
    ['dueSoonBookings', () => model.dueSoonBookings({ today: '2026-10-24', days: 7, limit: 20 }), /"b"\."end_date" >= \$\d and "b"\."end_date" <= \$\d/],
    ['undatedBookings', () => model.undatedBookings(20), /"b"\."end_date" is null/],
    ['overAttachedBookings', () => model.overAttachedBookings(20), /"b"\."planned_quantity" is not null/],
    ['pendingExits', () => model.pendingExits(20), /"x"\."status" = \$\d/],
    // Sans client du tout : ni le sien, ni celui de son booking.
    ['containersWithoutClient', () => model.containersWithoutClient(20), new RegExp(`${effectiveClient('x').source} IS NULL`)],
  ])('%s returns its first rows and the real total (window count before the limit)', async (_name, call, filter) => {
    db.fake.when(/select/, [ROW]);

    const result = await call();
    expect(result.count).toBe(23);
    expect(result.items).toEqual([{ id: 1 }]);
    const { sql } = lastQuery();
    expect(sql).toMatch(/count\(\*\) OVER\(\)/);
    expect(sql).toMatch(filter);
    expect(sql).toMatch(/limit \$\d/);
  });

  it('an empty source gives count 0', async () => {
    expect(await model.undatedBookings(20)).toEqual({ items: [], count: 0 });
  });

  it('dueSoonBookings keeps the bookings that still have containers to remove, nearest deadline first', async () => {
    await model.dueSoonBookings({ today: '2026-10-24', days: 7, limit: 20 });
    const { sql, bindings } = lastQuery();
    expect(sql).toMatch(/> 0/);
    expect(sql).toMatch(/order by "b"\."end_date" asc/);
    expect(bindings).toEqual(expect.arrayContaining(['2026-10-24', '2026-10-30']));
  });
});

describe('activity', () => {
  it('recentMovements lists recorded movements, cancelled ones included, with author, client and exit slip', async () => {
    await model.recentMovements(10);
    const { sql } = lastQuery();
    expect(sql).toMatch(/left join "users" as "u"/);
    expect(sql).toMatch(/left join "exit_documents" as "ed"/);
    expect(sql).toMatch(/"u"\."full_name" as "author"/);
    expect(sql).not.toMatch(/password/);
    expect(sql).toMatch(/order by "m"\."created_at" desc, "m"\."id" desc/);
    // L'historique reconstitué par la migration n'est pas une opération de l'équipe.
    expect(sql).toMatch(/not "m"\."source" = \$1/);
    expect(lastQuery().bindings[0]).toBe('migration');
  });

  it('recentBookings lists the last active bookings with client and author', async () => {
    await model.recentBookings(10);
    const { sql } = lastQuery();
    expect(sql).toMatch(/"b"\."deleted_at" is null/);
    expect(sql).toMatch(/"u"\."full_name" as "author"/);
    expect(sql).toMatch(/order by "b"\."created_at" desc, "b"\."id" desc/);
  });
});
