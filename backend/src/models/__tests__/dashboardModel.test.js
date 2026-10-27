// Requêtes du tableau de bord : le SQL vérifié est celui qui partirait en base (faux client Knex).
// Chaque indicateur est une agrégation (COUNT / SUM / GROUP BY), jamais un parcours en JavaScript.
jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const model = require('../dashboardModel');

const PERIOD = { date_from: '2026-09-20', date_to: '2026-10-19' };
const DOUALA_START = /\(\$\d+::date\)::timestamp AT TIME ZONE 'Africa\/Douala'/;
const DOUALA_END = /\(\$\d+::date \+ 1\)::timestamp AT TIME ZONE 'Africa\/Douala'/;

afterEach(() => {
  db.fake.reset();
});

const lastQuery = () => db.fake.queries.at(-1);

describe('containerBreakdown', () => {
  it('counts containers by type, state and processing in one grouped query', async () => {
    db.fake.when(/from "containers"/, [
      { type: '40FT', state: 'PLEIN', status: 'en_attente', is_processed: false, count: '91' },
      { type: '20FT', state: 'VIDE', status: 'traite', is_processed: true, count: 21 },
    ]);

    const rows = await model.containerBreakdown();

    expect(rows).toEqual([
      { type: '40FT', state: 'PLEIN', status: 'en_attente', is_processed: false, count: 91 },
      { type: '20FT', state: 'VIDE', status: 'traite', is_processed: true, count: 21 },
    ]);
    expect(lastQuery().sql).toMatch(/group by "type", "state", "status", "is_processed"/);
    expect(db.fake.queries).toHaveLength(1);
  });
});

describe('vehicleBreakdown', () => {
  it('counts active vehicles by type and status', async () => {
    db.fake.when(/from "vehicles"/, [{ type: 'PORTEUR', status: 'disponible', count: '4' }]);

    expect(await model.vehicleBreakdown()).toEqual([{ type: 'PORTEUR', status: 'disponible', count: 4 }]);
    expect(lastQuery().sql).toMatch(/"deleted_at" is null/);
    expect(lastQuery().sql).toMatch(/group by "type", "status"/);
  });
});

describe('countBookingsCreated', () => {
  it('counts active bookings created during the period, in Douala days', async () => {
    db.fake.when(/from "bookings"/, [{ count: '7' }]);

    expect(await model.countBookingsCreated(PERIOD)).toBe(7);
    const { sql, bindings } = lastQuery();
    expect(sql).toMatch(/"deleted_at" is null/);
    expect(sql).toMatch(DOUALA_START);
    expect(sql).toMatch(DOUALA_END);
    // Les deux jours de la période, puis le « limit 1 » de first().
    expect(bindings.slice(0, 2)).toEqual(['2026-09-20', '2026-10-19']);
  });

  it('returns 0 for an empty result', async () => {
    expect(await model.countBookingsCreated(PERIOD)).toBe(0);
  });
});

describe('countProcessedContainers', () => {
  // Depuis la refonte IN/OUT, un IN est une arrivée : « traité » = statut traite, daté de sa sortie.
  it('counts the containers processed whose exit falls in the period', async () => {
    db.fake.when(/from "containers"/, [{ count: 12 }]);

    expect(await model.countProcessedContainers(PERIOD)).toBe(12);
    const { sql, bindings } = lastQuery();
    expect(sql).toMatch(/"status" = \$1/);
    expect(sql).toMatch(/departure_datetime >= /);
    expect(sql).toMatch(DOUALA_START);
    expect(bindings[0]).toBe('traite');
  });
});

describe('fuelTotals', () => {
  it('sums liters and amount of the active transactions of the period', async () => {
    db.fake.when(/from "fuel_transactions"/, [{ count: '3', total_liters: '470.50', total_amount: '390100.00' }]);

    expect(await model.fuelTotals(PERIOD)).toEqual({ count: 3, total_liters: 470.5, total_amount: 390100 });
    const { sql, bindings } = lastQuery();
    expect(sql).toMatch(/"deleted_at" is null/);
    expect(sql).toMatch(/"transaction_date" >= \$1/);
    expect(sql).toMatch(/"transaction_date" <= \$2/);
    expect(bindings.slice(0, 2)).toEqual(['2026-09-20', '2026-10-19']);
  });

  it('returns zeros when the table has no row (SUM is NULL)', async () => {
    db.fake.when(/from "fuel_transactions"/, [{ count: '0', total_liters: null, total_amount: null }]);
    expect(await model.fuelTotals(PERIOD)).toEqual({ count: 0, total_liters: 0, total_amount: 0 });
  });
});

describe('salesTotals', () => {
  const CALENDAR = { today: '2026-10-19', monthStart: '2026-10-01' };

  it('counts the period sales and sums the period, the day and the month in one query', async () => {
    db.fake.when(/from "sales"/, [{ count: '4', period_amount: '1200000.00', day_amount: '300000.00', month_amount: '800000.50' }]);

    expect(await model.salesTotals(PERIOD, CALENDAR)).toEqual({
      count: 4,
      period_amount: 1200000,
      day_amount: 300000,
      month_amount: 800000.5,
    });
    const { sql, bindings } = lastQuery();
    expect(sql).toMatch(/FILTER \(WHERE "sale_date" BETWEEN/);
    // Une seule lecture, bornée à la plus large des deux fenêtres (période, mois en cours).
    expect(sql).toMatch(/where "sale_date" >= \$\d+ and "sale_date" <= \$\d+/);
    expect(db.fake.queries).toHaveLength(1);
    expect(bindings).toEqual(expect.arrayContaining(['2026-10-19', '2026-10-01', '2026-09-20']));
  });

  it('widens the scan to the current month when it starts before the period', async () => {
    db.fake.when(/from "sales"/, [{ count: 0, period_amount: null, day_amount: null, month_amount: null }]);
    await model.salesTotals({ date_from: '2026-10-10', date_to: '2026-10-12' }, CALENDAR);
    const { bindings } = lastQuery();
    // Bornes du scan : 1er du mois (avant la période) puis aujourd'hui (après la période),
    // suivies du « limit 1 » de first().
    expect(bindings.slice(-3, -1)).toEqual(['2026-10-01', '2026-10-19']);
  });

  it('widens the scan to the end of a period that finishes after today', async () => {
    db.fake.when(/from "sales"/, [{ count: 0, period_amount: null, day_amount: null, month_amount: null }]);
    await model.salesTotals({ date_from: '2026-10-05', date_to: '2026-10-25' }, CALENDAR);
    expect(lastQuery().bindings.slice(-3, -1)).toEqual(['2026-10-01', '2026-10-25']);
  });

  it('returns zeros for empty periods', async () => {
    db.fake.when(/from "sales"/, [{ count: 0, period_amount: null, day_amount: null, month_amount: null }]);
    expect(await model.salesTotals(PERIOD, CALENDAR)).toEqual({ count: 0, period_amount: 0, day_amount: 0, month_amount: 0 });
  });
});

describe('cashTotals', () => {
  it('sums effective IN and OUT of the period: corrected entries and their reversals cancel out', async () => {
    db.fake.when(/from "cash_transactions"/, [{ total_in: '500000.00', total_out: '120000.00' }]);

    expect(await model.cashTotals(PERIOD)).toEqual({ total_in: 500000, total_out: 120000 });
    const { sql } = lastQuery();
    expect(sql).toMatch(/"c"\."reversal_of" is null/);
    expect(sql).toMatch(/not exists \(select 1 from "cash_transactions" as "r" where "r"\."reversal_of" = "c"\."id"\)/);
    expect(sql).toMatch(/FILTER \(WHERE "c"\."transaction_type" = 'IN'\)/);
    expect(sql).toMatch(/FILTER \(WHERE "c"\."transaction_type" = 'OUT'\)/);
  });

  it('returns zeros for an empty period', async () => {
    db.fake.when(/from "cash_transactions"/, [{ total_in: null, total_out: null }]);
    expect(await model.cashTotals(PERIOD)).toEqual({ total_in: 0, total_out: 0 });
  });
});

describe('daily series', () => {
  it('salesByDay sums sales per day', async () => {
    db.fake.when(/from "sales"/, [{ day: '2026-10-18', amount: '150000.00' }]);

    expect(await model.salesByDay(PERIOD)).toEqual([{ day: '2026-10-18', amount: 150000 }]);
    expect(lastQuery().sql).toMatch(/group by "sale_date"/);
    expect(lastQuery().sql).toMatch(/"sale_date"::text as "day"/i);
  });

  it('movementsByDay counts active movements per Douala day and type', async () => {
    db.fake.when(/from "container_movements"/, [
      { day: '2026-10-18', movement_type: 'IN', count: '5' },
      { day: '2026-10-18', movement_type: 'OUT', count: 1 },
    ]);

    expect(await model.movementsByDay(PERIOD)).toEqual([
      { day: '2026-10-18', movement_type: 'IN', count: 5 },
      { day: '2026-10-18', movement_type: 'OUT', count: 1 },
    ]);
    const { sql } = lastQuery();
    expect(sql).toMatch(/AT TIME ZONE 'Africa\/Douala'\)::date::text as "day"/i);
    expect(sql).toMatch(/"cancelled_at" is null/);
    expect(sql).toMatch(DOUALA_END);
  });
});

describe('rankings', () => {
  it('topClientsByRevenue ranks clients by revenue and limits the list', async () => {
    db.fake.when(/from "sales"/, [{ client_id: 5, name: 'SOBRO TRANSIT', amount: '900000.00' }]);

    expect(await model.topClientsByRevenue(PERIOD, 5)).toEqual([{ client_id: 5, name: 'SOBRO TRANSIT', amount: 900000 }]);
    const { sql, bindings } = lastQuery();
    expect(sql).toMatch(/inner join "clients"/);
    expect(sql).toMatch(/group by "c"\."id", "c"\."name"/);
    expect(sql).toMatch(/order by "amount" desc, "c"\."name" asc/);
    expect(sql).toMatch(/limit \$\d+/);
    expect(bindings.at(-1)).toBe(5);
  });

  it('topVehiclesByMissions counts started, non cancelled missions (deleted vehicles keep their history)', async () => {
    db.fake.when(/from "vehicle_missions"/, [{ vehicle_id: 7, plate_number: 'TRSRLT0018', count: '9' }]);

    expect(await model.topVehiclesByMissions(PERIOD, 5)).toEqual([{ vehicle_id: 7, plate_number: 'TRSRLT0018', count: 9 }]);
    const { sql } = lastQuery();
    expect(sql).toMatch(/"vm"\."cancelled_at" is null/);
    expect(sql).toMatch(DOUALA_START);
    expect(sql).toMatch(/order by "count" desc, "v"\."plate_number" asc/);
    expect(sql).not.toMatch(/"v"\."deleted_at" is null/);
  });

  it('fuelByVehicle sums the liters of each vehicle, the biggest consumers first', async () => {
    db.fake.when(/from "fuel_transactions"/, [{ vehicle_id: 7, plate_number: 'TRSRLT0018', liters: '260.50' }]);

    expect(await model.fuelByVehicle(PERIOD, 10)).toEqual([{ vehicle_id: 7, plate_number: 'TRSRLT0018', liters: 260.5 }]);
    const { sql } = lastQuery();
    expect(sql).toMatch(/"f"\."deleted_at" is null/);
    expect(sql).toMatch(/order by "liters" desc, "v"\."plate_number" asc/);
  });
});

describe('alert sources', () => {
  it('pendingContainersByType counts the containers on the yard (last movement = arrival) per type', async () => {
    db.fake.when(/from "containers"/, [{ type: '20FT', count: '111' }]);

    expect(await model.pendingContainersByType()).toEqual([{ type: '20FT', count: 111 }]);
    expect(lastQuery().sql).toMatch(/"last_movement_type" = \$1/);
    expect(lastQuery().bindings).toEqual(['IN']);
    expect(lastQuery().sql).toMatch(/group by "type"/);
  });

  it('vehiclesInMaintenance dates the maintenance from the audit log, else from the last update', async () => {
    db.fake.when(/from "vehicles"/, [{ id: 12, plate_number: 'CMSRNO0017', maintenance_since: '2026-10-08T09:00:00.000Z' }]);

    expect(await model.vehiclesInMaintenance()).toEqual([
      { id: 12, plate_number: 'CMSRNO0017', maintenance_since: '2026-10-08T09:00:00.000Z' },
    ]);
    const { sql, bindings } = lastQuery();
    // La date de mise en maintenance est lue dans le SELECT, avant le filtre sur le statut.
    expect(sql).toMatch(/"a"\."action" = \$1/);
    expect(sql).toMatch(/"a"\."resource" = \$2/);
    expect(sql).toMatch(/"v"\."status" = \$3/);
    expect(sql).toMatch(/"v"\."deleted_at" is null/);
    expect(sql).toMatch(/"a"\."resource_id" = "v"\."id"::text/);
    expect(sql).toMatch(/COALESCE\(/);
    expect(bindings).toEqual(['vehicle.maintenance_start', 'vehicles', 'maintenance']);
  });
});

describe('recent activity', () => {
  it('recentProcessedContainers lists the last processed containers, most recent first', async () => {
    db.fake.when(/from "containers"/, [
      { id: 501, container_number: 'MSKU1234567', updated_at: '2026-10-18T10:00:00.000Z', processed_at: '2026-10-18T09:00:00.000Z' },
    ]);

    const rows = await model.recentProcessedContainers(10);
    expect(rows).toHaveLength(1);
    const { sql, bindings } = lastQuery();
    expect(sql).toMatch(/"is_processed" = \$1/);
    expect(sql).toMatch(/order by "departure_datetime" desc nulls last, "id" desc/);
    expect(bindings).toEqual([true, 10]);
  });

  it('recentFuel lists the last active refuelings with the plate', async () => {
    db.fake.when(/from "fuel_transactions"/, [
      { id: 31, vehicle_plate: 'TRSRLT0018', amount: '215800.00', transaction_date: '2026-10-17' },
    ]);

    expect(await model.recentFuel(10)).toEqual([
      { id: 31, vehicle_plate: 'TRSRLT0018', amount: 215800, transaction_date: '2026-10-17' },
    ]);
    expect(lastQuery().sql).toMatch(/"f"\."deleted_at" is null/);
    expect(lastQuery().sql).toMatch(/order by "f"\."transaction_date" desc, "f"\."id" desc/);
  });

  it('recentBookings lists the last active bookings', async () => {
    db.fake.when(/from "bookings"/, [{ id: 103, booking_number: 'BK-2026-001', created_at: '2026-10-17T23:37:18.285Z' }]);

    expect(await model.recentBookings(10)).toEqual([
      { id: 103, booking_number: 'BK-2026-001', created_at: '2026-10-17T23:37:18.285Z' },
    ]);
    expect(lastQuery().sql).toMatch(/"deleted_at" is null/);
    expect(lastQuery().sql).toMatch(/order by "created_at" desc, "id" desc/);
  });
});
