const db = require('../config/db');
const { TIME_ZONE } = require('../validations/dates');

// Lectures du tableau de bord, en lecture seule. Toujours des agrégations côté base
// (COUNT / SUM / GROUP BY) : jamais de table parcourue en JavaScript. Chaque fonction ne renvoie
// que des nombres et des champs choisis (jamais `users.*`), prêts à être mis en forme par
// dashboardService. Les périodes sont des journées entières à l'heure de Douala, bornes incluses.

const BOOKINGS = 'bookings';
const CONTAINERS = 'containers';
const MOVEMENTS = 'container_movements';
const VEHICLES = 'vehicles';
const MISSIONS = 'vehicle_missions';
const FUEL = 'fuel_transactions';
const SALES = 'sales';
const CASH = 'cash_transactions';

const START_OF_DAY = `(?::date)::timestamp AT TIME ZONE '${TIME_ZONE}'`;
const END_OF_DAY = `(?::date + 1)::timestamp AT TIME ZONE '${TIME_ZONE}'`;

const toNumber = (value) => Number(value ?? 0);
const toAmount = (value) => Math.round(toNumber(value) * 100) / 100;
const toCount = (row) => toNumber(row?.count);

/** Instants (timestamptz) de la période : du début du premier jour à la fin du dernier, à Douala. */
function withinPeriod(query, column, { date_from: from, date_to: to }) {
  return query.whereRaw(`${column} >= ${START_OF_DAY} AND ${column} < ${END_OF_DAY}`, [from, to]);
}

/** Jours calendaires (colonne DATE) de la période. */
function withinDays(query, column, { date_from: from, date_to: to }) {
  return query.where(column, '>=', from).where(column, '<=', to);
}

// ---------------------------------------------------------------------------
// Indicateurs
// ---------------------------------------------------------------------------

/** Conteneurs par type, état, statut et traitement (une requête pour tous les décomptes). */
async function containerBreakdown() {
  const rows = await db(CONTAINERS)
    .groupBy('type', 'state', 'status', 'is_processed')
    .select('type', 'state', 'status', 'is_processed', db.raw('count(*)::int AS count'));
  return rows.map((row) => ({ ...row, count: toNumber(row.count) }));
}

/** Véhicules non supprimés par type et statut. */
async function vehicleBreakdown() {
  const rows = await db(VEHICLES)
    .whereNull('deleted_at')
    .groupBy('type', 'status')
    .select('type', 'status', db.raw('count(*)::int AS count'));
  return rows.map((row) => ({ ...row, count: toNumber(row.count) }));
}

/** Bookings non supprimés créés pendant la période. */
async function countBookingsCreated(period) {
  const row = await withinPeriod(db(BOOKINGS).whereNull('deleted_at'), 'created_at', period).count({ count: '*' }).first();
  return toCount(row);
}

/**
 * Conteneurs traités dont la sortie tombe dans la période. Depuis la refonte IN/OUT, un IN est une
 * arrivée : « traité » = statut traite, daté de sa dernière sortie (departure_datetime).
 */
async function countProcessedContainers(period) {
  const row = await withinPeriod(db(CONTAINERS).where('status', 'traite'), 'departure_datetime', period).count({ count: '*' }).first();
  return toCount(row);
}

/** Ravitaillements actifs de la période : nombre, litres, montant. */
async function fuelTotals(period) {
  const row = await withinDays(db(FUEL).whereNull('deleted_at'), 'transaction_date', period)
    .select(
      db.raw('count(*)::int AS count'),
      db.raw('COALESCE(sum(quantity_liters), 0) AS total_liters'),
      db.raw('COALESCE(sum(amount), 0) AS total_amount')
    )
    .first();
  return { count: toCount(row), total_liters: toAmount(row?.total_liters), total_amount: toAmount(row?.total_amount) };
}

/**
 * Ventes : nombre et chiffre d'affaires de la période, du jour et du mois en cours. Une seule
 * lecture, bornée à la plus large des deux fenêtres (période, début du mois → aujourd'hui).
 * @param {{ today: string, monthStart: string }} calendar - AAAA-MM-JJ, heure de Douala
 */
async function salesTotals(period, { today, monthStart }) {
  const { date_from: from, date_to: to } = period;
  const lower = from < monthStart ? from : monthStart;
  const upper = to > today ? to : today;
  const row = await db(SALES)
    .where('sale_date', '>=', lower)
    .where('sale_date', '<=', upper)
    .select(
      db.raw('count(*) FILTER (WHERE "sale_date" BETWEEN ? AND ?)::int AS count', [from, to]),
      db.raw('COALESCE(sum(total_amount) FILTER (WHERE "sale_date" BETWEEN ? AND ?), 0) AS period_amount', [from, to]),
      db.raw('COALESCE(sum(total_amount) FILTER (WHERE "sale_date" = ?), 0) AS day_amount', [today]),
      db.raw('COALESCE(sum(total_amount) FILTER (WHERE "sale_date" BETWEEN ? AND ?), 0) AS month_amount', [monthStart, today])
    )
    .first();
  return {
    count: toCount(row),
    period_amount: toAmount(row?.period_amount),
    day_amount: toAmount(row?.day_amount),
    month_amount: toAmount(row?.month_amount),
  };
}

/**
 * Entrées et sorties de caisse de la période. Une écriture corrigée et sa contre-écriture
 * s'annulent : ni l'une ni l'autre n'est comptée, sinon une erreur de saisie gonflerait les deux
 * totaux. Le solde, lui, vient du registre (cashTransactionModel.getBalance).
 */
async function cashTotals(period) {
  const query = db(`${CASH} as c`)
    .whereNull('c.reversal_of')
    .whereNotExists(function neverReversed() {
      this.select(db.raw('1')).from(`${CASH} as r`).whereRaw('?? = ??', ['r.reversal_of', 'c.id']);
    });
  const row = await withinDays(query, 'c.transaction_date', period)
    .select(
      db.raw(`COALESCE(sum(c.amount) FILTER (WHERE "c"."transaction_type" = 'IN'), 0) AS total_in`),
      db.raw(`COALESCE(sum(c.amount) FILTER (WHERE "c"."transaction_type" = 'OUT'), 0) AS total_out`)
    )
    .first();
  return { total_in: toAmount(row?.total_in), total_out: toAmount(row?.total_out) };
}

// ---------------------------------------------------------------------------
// Séries par jour et classements (graphiques)
// ---------------------------------------------------------------------------

/** Chiffre d'affaires par jour (seuls les jours avec une vente ; le service complète par des zéros). */
async function salesByDay(period) {
  const rows = await withinDays(db(SALES), 'sale_date', period)
    .groupBy('sale_date')
    .orderBy('sale_date')
    .select(db.raw('"sale_date"::text AS "day"'), db.raw('COALESCE(sum(total_amount), 0) AS amount'));
  return rows.map((row) => ({ day: row.day, amount: toAmount(row.amount) }));
}

/** Mouvements actifs par jour (heure de Douala) et par sens, IN / OUT. */
async function movementsByDay(period) {
  const day = `(movement_datetime AT TIME ZONE '${TIME_ZONE}')::date::text`;
  const rows = await withinPeriod(db(MOVEMENTS).whereNull('cancelled_at'), 'movement_datetime', period)
    .groupByRaw(`${day}, movement_type`)
    .orderByRaw(`${day}`)
    .select(db.raw(`${day} AS "day"`), 'movement_type', db.raw('count(*)::int AS count'));
  return rows.map((row) => ({ day: row.day, movement_type: row.movement_type, count: toNumber(row.count) }));
}

/** Clients par chiffre d'affaires de la période, les meilleurs d'abord (ventes sans client ignorées). */
async function topClientsByRevenue(period, limit) {
  const rows = await withinDays(db(`${SALES} as s`).join('clients as c', 'c.id', 's.client_id'), 's.sale_date', period)
    .groupBy('c.id', 'c.name')
    .select('c.id as client_id', 'c.name', db.raw('COALESCE(sum(s.total_amount), 0) AS amount'))
    .orderBy([
      { column: 'amount', order: 'desc' },
      { column: 'c.name', order: 'asc' },
    ])
    .limit(limit);
  return rows.map((row) => ({ client_id: row.client_id, name: row.name, amount: toAmount(row.amount) }));
}

/**
 * Véhicules par nombre de missions commencées pendant la période (missions annulées exclues).
 * Un véhicule supprimé garde ses missions : l'historique reste juste.
 */
async function topVehiclesByMissions(period, limit) {
  const rows = await withinPeriod(
    db(`${MISSIONS} as vm`).join('vehicles as v', 'v.id', 'vm.vehicle_id').whereNull('vm.cancelled_at'),
    'vm.started_at',
    period
  )
    .groupBy('v.id', 'v.plate_number')
    .select('v.id as vehicle_id', 'v.plate_number', db.raw('count(vm.id)::int AS count'))
    .orderBy([
      { column: 'count', order: 'desc' },
      { column: 'v.plate_number', order: 'asc' },
    ])
    .limit(limit);
  return rows.map((row) => ({ vehicle_id: row.vehicle_id, plate_number: row.plate_number, count: toNumber(row.count) }));
}

/** Litres de carburant par véhicule pendant la période, les plus gros consommateurs d'abord. */
async function fuelByVehicle(period, limit) {
  const rows = await withinDays(
    db(`${FUEL} as f`).join('vehicles as v', 'v.id', 'f.vehicle_id').whereNull('f.deleted_at'),
    'f.transaction_date',
    period
  )
    .groupBy('v.id', 'v.plate_number')
    .select('v.id as vehicle_id', 'v.plate_number', db.raw('COALESCE(sum(f.quantity_liters), 0) AS liters'))
    .orderBy([
      { column: 'liters', order: 'desc' },
      { column: 'v.plate_number', order: 'asc' },
    ])
    .limit(limit);
  return rows.map((row) => ({ vehicle_id: row.vehicle_id, plate_number: row.plate_number, liters: toAmount(row.liters) }));
}

// ---------------------------------------------------------------------------
// Sources d'alertes
// ---------------------------------------------------------------------------

/** Conteneurs sur le parc (dernier mouvement = arrivée), par type : le stock qui immobilise le parc. */
async function pendingContainersByType() {
  const rows = await db(CONTAINERS).where('last_movement_type', 'IN').groupBy('type').select('type', db.raw('count(*)::int AS count'));
  return rows.map((row) => ({ type: row.type, count: toNumber(row.count) }));
}

/**
 * Véhicules actuellement en maintenance et depuis quand : la dernière mise en maintenance du
 * journal d'audit ; à défaut (changement fait autrement), la dernière modification du véhicule.
 */
async function vehiclesInMaintenance() {
  const since = `COALESCE(
    (SELECT "a"."created_at" FROM audit_logs AS "a"
      WHERE "a"."action" = ? AND "a"."resource" = ? AND "a"."resource_id" = "v"."id"::text
      ORDER BY "a"."created_at" DESC, "a"."id" DESC LIMIT 1),
    "v"."updated_at"
  )`;
  const rows = await db(`${VEHICLES} as v`)
    .where('v.status', 'maintenance')
    .whereNull('v.deleted_at')
    .select('v.id', 'v.plate_number', db.raw(`${since} AS maintenance_since`, ['vehicle.maintenance_start', 'vehicles']))
    .orderBy('v.id');
  return rows.map((row) => ({ id: row.id, plate_number: row.plate_number, maintenance_since: row.maintenance_since }));
}

// ---------------------------------------------------------------------------
// Activité récente
// ---------------------------------------------------------------------------

/** Derniers conteneurs traités (le plus récemment traité d'abord). */
async function recentProcessedContainers(limit) {
  return db(CONTAINERS)
    .where('is_processed', true)
    .select('id', 'container_number', 'updated_at', 'departure_datetime as processed_at')
    .orderBy([
      { column: 'departure_datetime', order: 'desc', nulls: 'last' },
      { column: 'id', order: 'desc' },
    ])
    .limit(limit);
}

/** Derniers ravitaillements actifs, avec la plaque du véhicule (même supprimé). */
async function recentFuel(limit) {
  const rows = await db(`${FUEL} as f`)
    .join('vehicles as v', 'v.id', 'f.vehicle_id')
    .whereNull('f.deleted_at')
    .select('f.id', 'v.plate_number as vehicle_plate', 'f.amount', 'f.transaction_date')
    .orderBy([
      { column: 'f.transaction_date', order: 'desc' },
      { column: 'f.id', order: 'desc' },
    ])
    .limit(limit);
  return rows.map((row) => ({ ...row, amount: toAmount(row.amount) }));
}

/** Derniers bookings non supprimés. */
async function recentBookings(limit) {
  return db(BOOKINGS)
    .whereNull('deleted_at')
    .select('id', 'booking_number', 'created_at')
    .orderBy([
      { column: 'created_at', order: 'desc' },
      { column: 'id', order: 'desc' },
    ])
    .limit(limit);
}

module.exports = {
  containerBreakdown,
  vehicleBreakdown,
  countBookingsCreated,
  countProcessedContainers,
  fuelTotals,
  salesTotals,
  cashTotals,
  salesByDay,
  movementsByDay,
  topClientsByRevenue,
  topVehiclesByMissions,
  fuelByVehicle,
  pendingContainersByType,
  vehiclesInMaintenance,
  recentProcessedContainers,
  recentFuel,
  recentBookings,
};
