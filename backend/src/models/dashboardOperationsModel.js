const db = require('../config/db');
const { TIME_ZONE } = require('../validations/dates');
const { STATUS_SQL, REMAINING_SQL, ATTACHED_SQL } = require('./bookingModel');

// Lectures du pilotage opérationnel (clients, bookings, conteneurs, mouvements), en lecture seule.
// Toujours des agrégations ou des listes bornées côté base : jamais une table parcourue en
// JavaScript. Les règles viennent de leur source unique : statut et reste d'un booking
// (bookingModel), présence sur le parc (`last_movement_type`, tenu par containerLifecycleModel),
// temps de séjour (utils/dwellTime : premier IN actif, rang `seq`, → dernier OUT actif).
// Périodes : journées entières à l'heure de Douala, bornes incluses.

const BOOKINGS = 'bookings';
const CONTAINERS = 'containers';
const MOVEMENTS = 'container_movements';
const CLIENTS = 'clients';

const START_OF_DAY = `(?::date)::timestamp AT TIME ZONE '${TIME_ZONE}'`;
const END_OF_DAY = `(?::date + 1)::timestamp AT TIME ZONE '${TIME_ZONE}'`;
const SERIES_UNITS = Object.freeze(['day', 'week', 'month']);

// Première arrivée active du conteneur `x` (dans l'ordre du cycle, pas des dates saisies).
const FIRST_IN_SQL = `(SELECT "m"."movement_datetime" FROM ${MOVEMENTS} AS "m"
  WHERE "m"."container_id" = "x"."id" AND "m"."cancelled_at" IS NULL AND "m"."movement_type" = 'IN'
  ORDER BY "m"."seq" ASC LIMIT 1)`;
// Dernier mouvement actif du conteneur `x`.
const LAST_ACTIVE_SQL = `(SELECT "l"."movement_datetime" FROM ${MOVEMENTS} AS "l"
  WHERE "l"."container_id" = "x"."id" AND "l"."cancelled_at" IS NULL
  ORDER BY "l"."seq" DESC LIMIT 1)`;
// Client effectif du conteneur `alias`, comme la liste des conteneurs (filtre « client ») : le sien,
// sinon celui de son booking (le formulaire ne demande un client que s'il diffère du booking).
const effectiveClient = (alias) =>
  `COALESCE("${alias}"."client_id", (SELECT "eb"."client_id" FROM ${BOOKINGS} AS "eb" WHERE "eb"."id" = "${alias}"."booking_id"))`;
// Jours (décimaux) depuis la première arrivée.
const DAYS_ON_YARD_SQL = `EXTRACT(EPOCH FROM (now() - ${FIRST_IN_SQL})) / 86400`;

const toNumber = (value) => Number(value ?? 0);
const toCount = (row) => toNumber(row?.count);
const toRounded = (value) => (value === null || value === undefined ? null : Math.round(Number(value)));

/** Instants de la période (`column` : SQL déjà sûr), avec leurs deux bornes. */
const periodSql = (column) => `${column} >= ${START_OF_DAY} AND ${column} < ${END_OF_DAY}`;

function withinPeriod(query, column, { date_from: from, date_to: to }) {
  return query.whereRaw(periodSql(column), [from, to]);
}

/** Premières lignes d'une liste et son nombre réel (`total` : count(*) OVER(), avant la limite). */
function listed(rows) {
  return { items: rows.map(({ total, ...item }) => item), count: toNumber(rows[0]?.total) };
}

const TOTAL = () => db.raw('count(*) OVER()::int AS total');

// ---------------------------------------------------------------------------
// Mouvements
// ---------------------------------------------------------------------------

/**
 * Arrivées (IN) et sorties (OUT) actives de la période, et annulations faites pendant la période.
 * Une seule lecture : les mouvements datés de la période ou annulés pendant celle-ci.
 */
async function movementTotals(period) {
  const { date_from: from, date_to: to } = period;
  const datedIn = periodSql('movement_datetime');
  const row = await db(MOVEMENTS)
    .whereRaw(`(${datedIn}) OR (${periodSql('cancelled_at')})`, [from, to, from, to])
    .select(
      db.raw(`count(*) FILTER (WHERE movement_type = 'IN' AND cancelled_at IS NULL AND ${datedIn})::int AS entrees`, [from, to]),
      db.raw(`count(*) FILTER (WHERE movement_type = 'OUT' AND cancelled_at IS NULL AND ${datedIn})::int AS sorties`, [from, to]),
      db.raw(`count(*) FILTER (WHERE ${periodSql('cancelled_at')})::int AS annulations`, [from, to])
    )
    .first();
  return { entrees: toNumber(row?.entrees), sorties: toNumber(row?.sorties), annulations: toNumber(row?.annulations) };
}

/**
 * Mouvements actifs par pas (jour, semaine commençant le lundi, mois) et par sens, à Douala.
 * Seuls les pas qui ont un mouvement sont renvoyés ; le service complète par des zéros.
 * @param {'day'|'week'|'month'} unit
 */
async function movementSeries(period, unit) {
  if (!SERIES_UNITS.includes(unit)) throw new Error(`Pas de série inconnu : ${unit}`);
  const bucket = `date_trunc('${unit}', "movement_datetime" AT TIME ZONE '${TIME_ZONE}')::date`;
  const rows = await withinPeriod(db(MOVEMENTS).whereNull('cancelled_at'), 'movement_datetime', period)
    .groupByRaw(`${bucket}, "movement_type"`)
    .orderByRaw(bucket)
    .select(db.raw(`${bucket}::text AS bucket`), 'movement_type', db.raw('count(*)::int AS count'));
  return rows.map((row) => ({ bucket: row.bucket, movement_type: row.movement_type, count: toNumber(row.count) }));
}

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

/**
 * Bookings clôturés pendant la période. Date de clôture : la dernière sortie active de ses
 * conteneurs (celle qui a soldé le booking) ; statut « cloture » selon la règle partagée.
 */
async function countBookingsClosed(period) {
  const closures = db(`${BOOKINGS} as b`)
    .join(`${CONTAINERS} as x`, 'x.booking_id', 'b.id')
    .join(`${MOVEMENTS} as m`, function activeExits() {
      this.on('m.container_id', 'x.id').andOnVal('m.movement_type', 'OUT').andOnNull('m.cancelled_at');
    })
    .whereNull('b.deleted_at')
    .whereRaw(`${STATUS_SQL} = 'cloture'`)
    .groupBy('b.id')
    .select('b.id', db.raw('max("m"."movement_datetime") AS closed_at'))
    .as('k');
  const row = await withinPeriod(db.from(closures), '"k"."closed_at"', period).count({ count: '*' }).first();
  return toCount(row);
}

// ---------------------------------------------------------------------------
// Parc
// ---------------------------------------------------------------------------

/** Conteneurs sur le parc (dernier mouvement = arrivée), par type et état, avec leur ancienneté. */
async function yardBreakdown() {
  const rows = await db(`${CONTAINERS} as x`)
    .where('x.last_movement_type', 'IN')
    .groupBy('x.type', 'x.state')
    .select(
      'x.type',
      'x.state',
      db.raw('count(*)::int AS count'),
      db.raw(`COALESCE(sum(${DAYS_ON_YARD_SQL}), 0) AS total_days`),
      db.raw(`max(${DAYS_ON_YARD_SQL}) AS max_days`)
    );
  return rows.map((row) => ({
    type: row.type,
    state: row.state,
    count: toNumber(row.count),
    total_days: toNumber(row.total_days),
    max_days: toNumber(row.max_days),
  }));
}

/** Les plus anciens sur le parc (première arrivée la plus lointaine). */
async function oldestOnYard(limit) {
  return db(`${CONTAINERS} as x`)
    .leftJoin(`${CLIENTS} as c`, 'c.id', db.raw(effectiveClient('x')))
    .leftJoin(`${BOOKINGS} as b`, 'b.id', 'x.booking_id')
    .where('x.last_movement_type', 'IN')
    .select(
      'x.id',
      'x.container_number',
      'x.type',
      'x.state',
      'c.id as client_id',
      'c.name as client_name',
      'x.booking_id',
      'b.booking_number',
      db.raw(`${FIRST_IN_SQL} AS first_in`)
    )
    .orderByRaw('"first_in" asc nulls last, "x"."id" asc')
    .limit(limit);
}

/**
 * Temps de séjour des conteneurs sortis pendant la période et toujours dehors : première arrivée
 * → dernière sortie (même définition que la fiche). Moyenne et médiane en minutes ;
 * `reconstructed` : séjours dont une date vient de l'historique reconstitué (durée indicative).
 */
async function exitDwell(period) {
  const stays = db(`${CONTAINERS} as x`)
    .where('x.last_movement_type', 'OUT')
    .select(
      db.raw(`${LAST_ACTIVE_SQL} AS ended_at`),
      db.raw(`${FIRST_IN_SQL} AS started_at`),
      db.raw(`EXISTS (SELECT 1 FROM ${MOVEMENTS} AS "r"
        WHERE "r"."container_id" = "x"."id" AND "r"."cancelled_at" IS NULL AND "r"."source" = 'migration') AS reconstructed`)
    );
  const minutes = 'GREATEST(0, EXTRACT(EPOCH FROM (ended_at - started_at)) / 60)';
  const row = await withinPeriod(db.with('stays', stays).from('stays').whereNotNull('started_at'), 'ended_at', period)
    .select(
      db.raw('count(*)::int AS count'),
      db.raw(`avg(${minutes}) AS avg_minutes`),
      db.raw(`percentile_cont(0.5) WITHIN GROUP (ORDER BY ${minutes}) AS median_minutes`),
      db.raw('count(*) FILTER (WHERE reconstructed)::int AS reconstructed')
    )
    .first();
  return {
    count: toCount(row),
    avg_minutes: toRounded(row?.avg_minutes),
    median_minutes: toRounded(row?.median_minutes),
    reconstructed: toNumber(row?.reconstructed),
  };
}

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

/** Mouvements actifs de la période sur des conteneurs rattachés à un client (client effectif). */
function clientMovements(period) {
  return withinPeriod(
    db(`${MOVEMENTS} as m`).join(`${CONTAINERS} as x`, 'x.id', 'm.container_id').whereNull('m.cancelled_at').whereRaw(`${effectiveClient('x')} IS NOT NULL`),
    '"m"."movement_datetime"',
    period
  );
}

/** Clients actifs : au moins un conteneur entré ou sorti pendant la période. */
async function countActiveClients(period) {
  const row = await clientMovements(period).select(db.raw(`count(distinct ${effectiveClient('x')})::int AS count`)).first();
  return toCount(row);
}

/**
 * Clients les plus actifs de la période (entrées + sorties), avec leur situation actuelle :
 * conteneurs sur le parc, bookings non clôturés, bookings en retard.
 */
async function topClients(period, limit) {
  const activity = clientMovements(period)
    .groupByRaw(effectiveClient('x'))
    .select(
      db.raw(`${effectiveClient('x')} AS client_id`),
      db.raw(`count(*) FILTER (WHERE "m"."movement_type" = 'IN')::int AS entrees`),
      db.raw(`count(*) FILTER (WHERE "m"."movement_type" = 'OUT')::int AS sorties`)
    )
    .as('a');
  const bookingsWith = (condition) =>
    `(SELECT count(*) FROM ${BOOKINGS} AS b WHERE b.client_id = "c"."id" AND b.deleted_at IS NULL AND ${STATUS_SQL} ${condition})::int`;
  const rows = await db(`${CLIENTS} as c`)
    .join(activity, 'a.client_id', 'c.id')
    .select(
      'c.id',
      'c.name',
      'c.type',
      'a.entrees',
      'a.sorties',
      db.raw(`(SELECT count(*) FROM ${CONTAINERS} AS "y" WHERE ${effectiveClient('y')} = "c"."id" AND "y"."last_movement_type" = 'IN')::int AS sur_parc`),
      db.raw(`${bookingsWith("<> 'cloture'")} AS bookings_actifs`),
      db.raw(`${bookingsWith("= 'retard'")} AS bookings_retard`)
    )
    .orderByRaw('"a"."entrees" + "a"."sorties" DESC, "c"."name" ASC')
    .limit(limit);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    entrees: toNumber(row.entrees),
    sorties: toNumber(row.sorties),
    sur_parc: toNumber(row.sur_parc),
    bookings_actifs: toNumber(row.bookings_actifs),
    bookings_retard: toNumber(row.bookings_retard),
  }));
}

// ---------------------------------------------------------------------------
// Sources des alertes : premières lignes et nombre réel
// ---------------------------------------------------------------------------

function activeBookings() {
  return db(`${BOOKINGS} as b`).leftJoin(`${CLIENTS} as c`, 'c.id', 'b.client_id').whereNull('b.deleted_at');
}

const BOOKING_COLUMNS = () => ['b.id', 'b.booking_number', 'b.client_id', 'c.name as client_name'];

/**
 * Bookings qui ont encore des conteneurs à enlever et dont la date de fin tombe dans les `days`
 * prochains jours, aujourd'hui compris : l'échéance la plus proche d'abord.
 */
async function dueSoonBookings({ today, days, limit }) {
  const last = new Date(`${today}T12:00:00Z`);
  last.setUTCDate(last.getUTCDate() + days - 1);
  const rows = await activeBookings()
    .where('b.end_date', '>=', today)
    .where('b.end_date', '<=', last.toISOString().slice(0, 10))
    .whereRaw(`${REMAINING_SQL} > 0`)
    .select(...BOOKING_COLUMNS(), db.raw('"b"."end_date"::text AS end_date'), db.raw(`${REMAINING_SQL}::int AS remaining`), TOTAL())
    .orderBy([
      { column: 'b.end_date', order: 'asc' },
      { column: 'b.id', order: 'asc' },
    ])
    .limit(limit);
  return listed(rows);
}

/** Bookings sans date de fin qui ont des conteneurs à enlever : ils ne peuvent jamais passer « en retard ». */
async function undatedBookings(limit) {
  const rows = await activeBookings()
    .whereNull('b.end_date')
    .whereRaw(`${REMAINING_SQL} > 0`)
    .select(...BOOKING_COLUMNS(), 'b.created_at', db.raw(`${REMAINING_SQL}::int AS remaining`), TOTAL())
    .orderBy([
      { column: 'b.created_at', order: 'asc' },
      { column: 'b.id', order: 'asc' },
    ])
    .limit(limit);
  return listed(rows);
}

/** Bookings qui ont plus de conteneurs rattachés que de conteneurs prévus. */
async function overAttachedBookings(limit) {
  const rows = await activeBookings()
    .whereNotNull('b.planned_quantity')
    .whereRaw(`${ATTACHED_SQL} > "b"."planned_quantity"`)
    .select(...BOOKING_COLUMNS(), 'b.planned_quantity', db.raw(`${ATTACHED_SQL}::int AS attached`), TOTAL())
    .orderBy('b.id')
    .limit(limit);
  return listed(rows);
}

/** Conteneurs sortis dont le traitement n'est pas terminé (statut « en cours ») : la sortie la plus ancienne d'abord. */
async function pendingExits(limit) {
  const rows = await db(`${CONTAINERS} as x`)
    .leftJoin(`${CLIENTS} as c`, 'c.id', db.raw(effectiveClient('x')))
    .where('x.status', 'en_cours')
    .select('x.id', 'x.container_number', 'x.type', 'x.state', 'c.name as client_name', db.raw(`${LAST_ACTIVE_SQL} AS exited_at`), TOTAL())
    .orderByRaw('"exited_at" asc nulls last, "x"."id" asc')
    .limit(limit);
  return listed(rows);
}

/** Conteneurs sans client (ni le leur, ni celui de leur booking) : ils échappent au suivi par client. */
async function containersWithoutClient(limit) {
  const rows = await db(`${CONTAINERS} as x`)
    .leftJoin(`${BOOKINGS} as b`, 'b.id', 'x.booking_id')
    .whereRaw(`${effectiveClient('x')} IS NULL`)
    .select('x.id', 'x.container_number', 'x.booking_id', 'b.booking_number', 'x.created_at', TOTAL())
    .orderBy([
      { column: 'x.created_at', order: 'asc' },
      { column: 'x.id', order: 'asc' },
    ])
    .limit(limit);
  return listed(rows);
}

// ---------------------------------------------------------------------------
// Activité récente
// ---------------------------------------------------------------------------

/**
 * Derniers mouvements enregistrés (annulés compris, signalés), avec auteur, client et bon de sortie.
 * L'historique reconstitué par la migration n'est pas une opération de l'équipe : il est exclu.
 */
async function recentMovements(limit) {
  return db(`${MOVEMENTS} as m`)
    .join(`${CONTAINERS} as x`, 'x.id', 'm.container_id')
    .leftJoin('users as u', 'u.id', 'm.user_id')
    .leftJoin(`${CLIENTS} as c`, 'c.id', db.raw(effectiveClient('x')))
    .leftJoin('exit_documents as ed', 'ed.movement_id', 'm.id')
    .whereNot('m.source', 'migration')
    .select(
      'm.id',
      'm.container_id',
      'x.container_number',
      'm.movement_type',
      'm.movement_datetime',
      'm.created_at',
      'm.cancelled_at',
      'm.source',
      'u.full_name as author',
      'c.name as client_name',
      'ed.document_number as exit_document_number'
    )
    .orderBy([
      { column: 'm.created_at', order: 'desc' },
      { column: 'm.id', order: 'desc' },
    ])
    .limit(limit);
}

/** Derniers bookings enregistrés (non supprimés), avec client et auteur. */
async function recentBookings(limit) {
  return activeBookings()
    .leftJoin('users as u', 'u.id', 'b.created_by')
    .select(...BOOKING_COLUMNS(), 'b.shipping_company', 'b.created_at', 'u.full_name as author')
    .orderBy([
      { column: 'b.created_at', order: 'desc' },
      { column: 'b.id', order: 'desc' },
    ])
    .limit(limit);
}

module.exports = {
  movementTotals,
  movementSeries,
  countBookingsClosed,
  yardBreakdown,
  oldestOnYard,
  exitDwell,
  countActiveClients,
  topClients,
  dueSoonBookings,
  undatedBookings,
  overAttachedBookings,
  pendingExits,
  containersWithoutClient,
  recentMovements,
  recentBookings,
};
