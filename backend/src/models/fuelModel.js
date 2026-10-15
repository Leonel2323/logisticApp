const db = require('../config/db');
const {
  FUEL_MAX_LITERS,
  FUEL_MAX_AMOUNT,
  FUEL_MAX_MILEAGE,
  FUEL_STATION_MAX_LENGTH,
  CONSUMPTION_ANOMALY_RATIO,
  PRICE_ANOMALY_RATIO,
  PRICE_REFERENCE_DAYS,
  ANOMALY_MIN_SAMPLES,
  ANOMALY_CODES,
  VEHICLE_HISTORY_MONTHS,
} = require('../constants/fuel');
const { isCalendarDay, todayInDouala } = require('../validations/dates');
const { normalizePlateNumber } = require('../utils/plateNumber');
const { pageOf, pagination, escapeLike, fullName } = require('../utils/pagination');

const TABLE = 'fuel_transactions';

// Une transaction supprimée garde sa ligne (deleted_at) : une dépense ne disparaît jamais.
// Toutes les lectures, tous les calculs et tous les contrôles de ce modèle l'ignorent.

// Champs qu'une création ou une modification peut écrire ; le reste (id, deleted_at…) est ignoré.
const EDITABLE_FIELDS = ['vehicle_id', 'quantity_liters', 'amount', 'mileage', 'station', 'transaction_date'];
const NUMERIC_FIELDS = ['vehicle_id', 'quantity_liters', 'amount', 'mileage'];
const ODOMETER_FIELDS = ['vehicle_id', 'transaction_date', 'mileage'];

const INT4_MAX = 2147483647;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

const vehicleNotFound = (id) => httpError(404, `Le véhicule #${id} n'existe pas.`);

// ---------------------------------------------------------------------------
// Formats et conversions
// ---------------------------------------------------------------------------

const numberFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const fr = (value) => numberFormat.format(value);
const km = (value) => `${fr(value)} km`;
const frDate = (day) => String(day).split('-').reverse().join('/');

/** numeric PostgreSQL (texte) ou nombre → nombre ; null reste null. */
const toNumber = (value) => (value == null ? null : Number(value));

/** Arrondi à 2 décimales sans l'erreur binaire de x * 100 (24,025 → 24,03, pas 24,02). */
function round2(value) {
  if (value == null) return null;
  const text = String(value);
  if (/e/i.test(text)) return Math.round(Number(value) * 100) / 100;
  return Number(`${Math.round(Number(`${text}e2`))}e-2`);
}

/** Entier strictement positif (nombre ou texte de chiffres), sinon null. */
function positiveInt(value) {
  if (typeof value === 'string' && !/^\s*\d+\s*$/.test(value)) return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const number = Number(value);
  return Number.isInteger(number) && number > 0 && number <= INT4_MAX ? number : null;
}

const isDay = (value) => typeof value === 'string' && isCalendarDay(value);

// ---------------------------------------------------------------------------
// Historique enrichi : coûts calculés et anomalies, à la lecture
// ---------------------------------------------------------------------------

// Rien de calculé n'est stocké : une saisie antérieure, une modification ou une suppression
// changerait les valeurs voisines. Tout part de l'historique actif complet, AVANT les filtres
// de l'appelant : filtrer d'abord fausserait la distance de la première ligne de la période.
//
// h : distance parcourue depuis le plein précédent du même véhicule.
//     Ordre chronologique du compteur : date, puis kilométrage (plusieurs pleins le même
//     jour), puis id. Le contrôle à l'écriture garantit que cet ordre est aussi celui du compteur.
const VEHICLE_ORDER = 'PARTITION BY f.vehicle_id ORDER BY f.transaction_date, f.mileage, f.id';

// s : coûts de la transaction (méthode « plein à plein » : les litres d'un plein ont servi
//     à parcourir la distance depuis le plein précédent) et références de comparaison, qui
//     excluent toujours la transaction elle-même (sinon elle diluerait son propre écart) :
//     - consommation : moyenne pondérée de tous les autres pleins du véhicule ;
//     - prix du litre : moyenne pondérée de la flotte sur les 90 jours précédents (le prix
//       à la pompe est le même pour tous les véhicules).
const VEHICLE_OTHERS =
  'PARTITION BY h.vehicle_id ORDER BY h.transaction_date, h.mileage, h.id ' +
  'ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING EXCLUDE CURRENT ROW';
const FLEET_RECENT =
  `ORDER BY h.transaction_date RANGE BETWEEN interval '${PRICE_REFERENCE_DAYS} days' PRECEDING ` +
  'AND CURRENT ROW EXCLUDE CURRENT ROW';

const COSTS = `
  h.amount / h.quantity_liters AS cost_per_liter,
  h.amount / NULLIF(h.distance_km, 0) AS cost_per_km,
  h.quantity_liters * 100 / NULLIF(h.distance_km, 0) AS consumption_l_per_100km,
  sum(h.quantity_liters) FILTER (WHERE h.distance_km > 0) OVER (${VEHICLE_OTHERS}) * 100
    / NULLIF(sum(h.distance_km) FILTER (WHERE h.distance_km > 0) OVER (${VEHICLE_OTHERS}), 0) AS reference_consumption,
  count(*) FILTER (WHERE h.distance_km > 0) OVER (${VEHICLE_OTHERS}) AS consumption_samples,
  sum(h.amount) OVER (${FLEET_RECENT}) / NULLIF(sum(h.quantity_liters) OVER (${FLEET_RECENT}), 0) AS reference_cost_per_liter,
  count(*) OVER (${FLEET_RECENT}) AS price_samples`;

// x : verdicts. Sous ANOMALY_MIN_SAMPLES transactions de référence, aucun verdict.
const VERDICTS = `
  COALESCE(s.consumption_l_per_100km > ? * s.reference_consumption AND s.consumption_samples >= ?, false) AS high_consumption,
  COALESCE(s.cost_per_liter > ? * s.reference_cost_per_liter AND s.price_samples >= ?, false) AS high_price`;

/** Transactions actives enrichies (t) et leur véhicule (v), même supprimé : l'historique garde la plaque. */
function enrichedQuery(trx = db) {
  return trx
    .with('h', (qb) =>
      qb
        .from(`${TABLE} as f`)
        .whereNull('f.deleted_at')
        .select(
          'f.*',
          trx.raw(`lag(f.mileage) OVER (${VEHICLE_ORDER}) AS previous_mileage`),
          trx.raw(`f.mileage - lag(f.mileage) OVER (${VEHICLE_ORDER}) AS distance_km`)
        )
    )
    .with('s', (qb) => qb.from('h').select('h.*', trx.raw(COSTS)))
    .with('x', (qb) =>
      qb
        .from('s')
        .select(
          's.*',
          trx.raw(VERDICTS, [CONSUMPTION_ANOMALY_RATIO, ANOMALY_MIN_SAMPLES, PRICE_ANOMALY_RATIO, ANOMALY_MIN_SAMPLES])
        )
    )
    .from('x as t')
    .leftJoin('vehicles as v', 'v.id', 't.vehicle_id');
}

/**
 * Filtres communs à la liste, aux KPIs et aux anomalies. Une valeur invalide (URL modifiée
 * à la main) est ignorée plutôt que de provoquer une erreur.
 */
function applyFilters(query, filters = {}) {
  const vehicleId = positiveInt(filters.vehicle_id);
  if (vehicleId) query.where('t.vehicle_id', vehicleId);

  const station = typeof filters.station === 'string' ? filters.station.trim() : '';
  if (station) query.whereRaw('lower(t.station) = lower(?)', [station]);

  if (isDay(filters.date_from)) query.where('t.transaction_date', '>=', filters.date_from);
  if (isDay(filters.date_to)) query.where('t.transaction_date', '<=', filters.date_to);

  if (typeof filters.search === 'string' && filters.search.trim()) {
    const text = filters.search.trim();
    // La plaque est stockée sans espace ni tiret : « LT-00 » doit trouver « LT0018 ».
    const plate = normalizePlateNumber(text);
    query.where((qb) => {
      qb.whereILike('t.station', `%${escapeLike(text)}%`);
      if (plate) qb.orWhereILike('v.plate_number', `%${escapeLike(plate)}%`);
    });
  }
  return query;
}

const LIST_COLUMNS = [
  't.id',
  't.vehicle_id',
  't.quantity_liters',
  't.amount',
  't.mileage',
  't.station',
  't.transaction_date',
  't.created_at',
  't.updated_at',
  't.created_by',
  't.previous_mileage',
  't.distance_km',
  't.cost_per_liter',
  't.cost_per_km',
  't.consumption_l_per_100km',
  't.reference_consumption',
  't.reference_cost_per_liter',
  't.high_consumption',
  't.high_price',
  'v.plate_number as vehicle_plate_number',
  'v.type as vehicle_type',
  'v.brand as vehicle_brand',
  'v.model as vehicle_model',
  'v.deleted_at as vehicle_deleted_at',
  // Nom de l'auteur seulement : jamais users.* (password_hash).
  'u.full_name as recorded_by_name',
];

// Le chauffeur est celui qui conduit le véhicule aujourd'hui (téléphone entier, jamais tronqué).
const DETAIL_COLUMNS = [
  'v.mileage as vehicle_mileage',
  'd.id as driver_id',
  'd.first_name as driver_first_name',
  'd.last_name as driver_last_name',
  'd.phone as driver_phone',
];

const LIST_ORDER = 't.transaction_date DESC, t.mileage DESC, t.id DESC';

/** Anomalies d'une ligne enrichie : code stable, message prêt à afficher et chiffres. */
function anomaliesOf(row) {
  const anomalies = [];
  const describe = (code, valueField, referenceField, text) => {
    const value = toNumber(row[valueField]);
    const reference = toNumber(row[referenceField]);
    const ratio = round2(value / reference);
    anomalies.push({ code, message: text(round2(value), round2(reference), ratio), value: round2(value), reference: round2(reference), ratio });
  };
  if (row.high_consumption) {
    describe(
      ANOMALY_CODES.HIGH_CONSUMPTION,
      'consumption_l_per_100km',
      'reference_consumption',
      (value, reference, ratio) =>
        `Consommation de ${fr(value)} L/100 km : ${fr(ratio)} fois la moyenne de ce véhicule (${fr(reference)} L/100 km).`
    );
  }
  if (row.high_price) {
    describe(
      ANOMALY_CODES.HIGH_PRICE,
      'cost_per_liter',
      'reference_cost_per_liter',
      (value, reference, ratio) =>
        `Prix du litre de ${fr(value)} FCFA : ${fr(ratio)} fois la moyenne de la flotte sur ${PRICE_REFERENCE_DAYS} jours (${fr(reference)} FCFA).`
    );
  }
  return anomalies;
}

/** Ligne enrichie → transaction exposée ; `detailed` ajoute compteur et chauffeur du véhicule. */
function toTransaction(row, { detailed = false } = {}) {
  let vehicle = null;
  if (row.vehicle_id) {
    vehicle = {
      id: row.vehicle_id,
      plate_number: row.vehicle_plate_number ?? null,
      type: row.vehicle_type ?? null,
      brand: row.vehicle_brand ?? null,
      model: row.vehicle_model ?? null,
      is_deleted: row.vehicle_deleted_at != null,
    };
    if (detailed) {
      vehicle.mileage = toNumber(row.vehicle_mileage);
      vehicle.driver = row.driver_id
        ? {
            id: row.driver_id,
            first_name: row.driver_first_name,
            last_name: row.driver_last_name,
            full_name: fullName(row.driver_first_name, row.driver_last_name),
            phone: row.driver_phone ?? null,
          }
        : null;
    }
  }

  return {
    id: row.id,
    vehicle_id: row.vehicle_id,
    quantity_liters: toNumber(row.quantity_liters),
    amount: toNumber(row.amount),
    mileage: toNumber(row.mileage),
    station: row.station ?? null,
    transaction_date: row.transaction_date,
    created_at: row.created_at,
    updated_at: row.updated_at ?? null,
    created_by: row.created_by ?? null,
    previous_mileage: toNumber(row.previous_mileage),
    distance_km: toNumber(row.distance_km),
    cost_per_liter: round2(row.cost_per_liter),
    cost_per_km: round2(row.cost_per_km),
    consumption_l_per_100km: round2(row.consumption_l_per_100km),
    vehicle,
    recorded_by: row.recorded_by_name ?? null,
    anomalies: anomaliesOf(row),
  };
}

/** Ligne brute de la table (suppression) : montants en nombres. */
function toRecord(row) {
  return {
    ...row,
    quantity_liters: toNumber(row.quantity_liters),
    amount: toNumber(row.amount),
    mileage: toNumber(row.mileage),
  };
}

// ---------------------------------------------------------------------------
// Lecture
// ---------------------------------------------------------------------------

async function paginatedList(filters, restrict = (query) => query) {
  const { page, limit, offset } = pageOf(filters);
  const filtered = () => restrict(applyFilters(enrichedQuery(), filters));

  const countQuery = filtered().count({ count: '*' }).first();
  // Départage par kilométrage puis id : une page ne répète ni ne saute jamais une ligne.
  const dataQuery = filtered()
    .leftJoin('users as u', 'u.id', 't.created_by')
    .select(LIST_COLUMNS)
    .orderByRaw(LIST_ORDER)
    .limit(limit)
    .offset(offset);

  const [{ count }, rows] = await Promise.all([countQuery, dataQuery]);
  return { data: rows.map((row) => toTransaction(row)), pagination: pagination(page, limit, count) };
}

/**
 * Transactions actives, plus récentes d'abord, avec véhicule, coûts calculés et anomalies.
 * Filtres : vehicle_id, station (exacte, sans casse), date_from / date_to (inclus),
 * search (station ou plaque), page, limit.
 */
async function findAll(filters = {}) {
  return paginatedList(filters);
}

/** Transaction active avec son véhicule (compteur, chauffeur actuel), ou null. */
async function findById(id, trx = db) {
  if (!positiveInt(id)) return null;
  const row = await enrichedQuery(trx)
    .leftJoin('users as u', 'u.id', 't.created_by')
    .leftJoin('drivers as d', 'd.id', 'v.driver_id')
    .where('t.id', positiveInt(id))
    .select(...LIST_COLUMNS, ...DETAIL_COLUMNS)
    .first();
  return row ? toTransaction(row, { detailed: true }) : null;
}

/** Dernier relevé actif du véhicule (au plus tard le jour `asOf` si fourni), ou undefined. */
function lastReading(trx, vehicleId, asOf = null) {
  const query = trx(TABLE).where({ vehicle_id: vehicleId }).whereNull('deleted_at');
  if (asOf) query.where('transaction_date', '<=', asOf);
  return query
    .orderBy([
      { column: 'transaction_date', order: 'desc' },
      { column: 'mileage', order: 'desc' },
      { column: 'id', order: 'desc' },
    ])
    .first('id', 'mileage', 'transaction_date');
}

/** Dernier kilométrage connu du véhicule, au plus tard le jour `asOf` si fourni ; null sans relevé. */
async function getLastMileage(vehicleId, { asOf = null, trx = db } = {}) {
  const reading = await lastReading(trx, vehicleId, asOf);
  return reading ? toNumber(reading.mileage) : null;
}

// Moyennes pondérées (Σ montants / Σ litres…), jamais des moyennes de ratios qu'un petit
// plein fausserait. Coût/km et consommation : seulement les pleins dont la distance est connue.
const STAT_COLUMNS = `
  count(*)::int AS count,
  COALESCE(sum(t.quantity_liters), 0) AS total_liters,
  COALESCE(sum(t.amount), 0) AS total_amount,
  COALESCE(sum(t.distance_km) FILTER (WHERE t.distance_km > 0), 0) AS total_distance_km,
  sum(t.amount) / NULLIF(sum(t.quantity_liters), 0) AS cost_per_liter_avg,
  sum(t.amount) FILTER (WHERE t.distance_km > 0) / NULLIF(sum(t.distance_km) FILTER (WHERE t.distance_km > 0), 0) AS cost_per_km_avg,
  sum(t.quantity_liters) FILTER (WHERE t.distance_km > 0) * 100 / NULLIF(sum(t.distance_km) FILTER (WHERE t.distance_km > 0), 0) AS consumption_l_per_100km_avg,
  count(*) FILTER (WHERE t.high_consumption OR t.high_price)::int AS anomalies_count`;

function toStats(row = {}) {
  return {
    count: Number(row.count ?? 0),
    total_liters: round2(row.total_liters ?? 0),
    total_amount: round2(row.total_amount ?? 0),
    total_distance_km: Number(row.total_distance_km ?? 0),
    cost_per_liter_avg: round2(row.cost_per_liter_avg),
    cost_per_km_avg: round2(row.cost_per_km_avg),
    consumption_l_per_100km_avg: round2(row.consumption_l_per_100km_avg),
    anomalies_count: Number(row.anomalies_count ?? 0),
  };
}

/** KPIs sur les mêmes filtres que la liste. */
async function getStats(filters = {}) {
  const row = await applyFilters(enrichedQuery(), filters).select(db.raw(STAT_COLUMNS)).first();
  return toStats(row);
}

function activeVehicle(trx, id) {
  return trx('vehicles')
    .where({ id })
    .whereNull('deleted_at')
    .first('id', 'plate_number', 'type', 'brand', 'model', 'mileage');
}

/** Les `count` derniers mois (AAAA-MM) jusqu'au mois en cours à Douala, du plus ancien au plus récent. */
function lastMonths(count) {
  const [year, month] = todayInDouala().split('-').map(Number);
  const current = year * 12 + (month - 1);
  return Array.from({ length: count }, (_, index) => {
    const value = current - (count - 1) + index;
    return `${Math.floor(value / 12)}-${String((value % 12) + 1).padStart(2, '0')}`;
  });
}

/**
 * KPIs d'un véhicule actif, dernier relevé et évolution mensuelle continue (mois sans
 * plein à zéro) sur les `months` derniers mois. null si le véhicule n'existe pas.
 */
async function getStatsByVehicle(vehicleId, { months = VEHICLE_HISTORY_MONTHS } = {}) {
  const id = positiveInt(vehicleId);
  if (!id) return null;
  const vehicle = await activeVehicle(db, id);
  if (!vehicle) return null;

  const series = lastMonths(Math.max(1, Math.min(Number(months) || VEHICLE_HISTORY_MONTHS, 120)));
  const [stats, monthlyRows, last] = await Promise.all([
    getStats({ vehicle_id: id }),
    enrichedQuery()
      .where('t.vehicle_id', id)
      .where('t.transaction_date', '>=', `${series[0]}-01`)
      .select(db.raw("to_char(t.transaction_date, 'YYYY-MM') AS month"), db.raw(STAT_COLUMNS))
      .groupByRaw("to_char(t.transaction_date, 'YYYY-MM')"),
    lastReading(db, id),
  ]);

  const byMonth = new Map(monthlyRows.filter((row) => row.month).map((row) => [row.month, row]));
  return {
    vehicle: { ...vehicle, mileage: toNumber(vehicle.mileage) },
    ...stats,
    last_mileage: last ? toNumber(last.mileage) : null,
    last_transaction_date: last ? last.transaction_date : null,
    monthly: series.map((month) => ({ month, ...toStats(byMonth.get(month)) })),
  };
}

/** Seulement les transactions suspectes (consommation ou prix du litre anormal). */
const suspicious = (query) => query.where((qb) => qb.where('t.high_consumption', true).orWhere('t.high_price', true));

/**
 * Transactions suspectes, paginées, plus récentes d'abord. Sans véhicule : toute la flotte ;
 * avec : null si le véhicule n'existe pas.
 */
async function detectAnomalies(vehicleId = null, filters = {}) {
  let scope = filters;
  if (vehicleId != null) {
    const id = positiveInt(vehicleId);
    if (!id || !(await activeVehicle(db, id))) return null;
    scope = { ...filters, vehicle_id: id };
  }
  return paginatedList(scope, suspicious);
}

const STATIONS_LIMIT = 200;

/**
 * Stations des transactions actives, les plus utilisées d'abord, regroupées sans tenir compte
 * de la casse (comme le filtre de la liste) et nommées par leur orthographe la plus fréquente.
 * @returns {Promise<{ name: string, count: number }[]>}
 */
async function getStations() {
  const rows = await db(TABLE)
    .whereNull('deleted_at')
    .whereNotNull('station')
    .select(db.raw('mode() WITHIN GROUP (ORDER BY station) AS name'), db.raw('count(*)::int AS count'))
    .groupByRaw('lower(station)')
    .orderBy([
      { column: 'count', order: 'desc' },
      { column: 'name', order: 'asc' },
    ])
    .limit(STATIONS_LIMIT);
  return rows.map((row) => ({ name: row.name, count: Number(row.count) }));
}

const EXPORT_MAX_ROWS = 10000;

/**
 * Toutes les transactions filtrées (sans pagination), plus récentes d'abord, pour l'export.
 * Au-delà de EXPORT_MAX_ROWS : 400, avant de lire les lignes.
 */
async function exportRows(filters = {}, { suspiciousOnly = false } = {}) {
  const restrict = suspiciousOnly ? suspicious : (query) => query;
  const filtered = () => restrict(applyFilters(enrichedQuery(), filters));

  const { count } = await filtered().count({ count: '*' }).first();
  if (Number(count) > EXPORT_MAX_ROWS) {
    throw httpError(
      400,
      `Trop de transactions à exporter (${fr(Number(count))}) : affinez les filtres (période, véhicule) ` +
        `pour en exporter ${fr(EXPORT_MAX_ROWS)} au plus.`
    );
  }
  const rows = await filtered().leftJoin('users as u', 'u.id', 't.created_by').select(LIST_COLUMNS).orderByRaw(LIST_ORDER);
  return rows.map((row) => toTransaction(row));
}

// ---------------------------------------------------------------------------
// Écriture — trx : transaction de l'appelant (journal d'audit) ; sinon, une transaction propre.
// ---------------------------------------------------------------------------

/** Nombre décimal positif, plafonné, au plus 2 décimales (numeric(…, 2)) : 400 sinon. */
function decimalField(value, { required, invalid, positive, max, tooBig, decimals }) {
  if (value == null || value === '') throw httpError(400, required);
  const number = typeof value === 'number' || typeof value === 'string' ? Number(String(value).trim()) : NaN;
  if (!Number.isFinite(number)) throw httpError(400, invalid);
  if (number <= 0) throw httpError(400, positive);
  if (number > max) throw httpError(400, tooBig(number));
  if (Math.abs(Math.round(number * 100) - number * 100) > 1e-6) throw httpError(400, decimals);
  return number;
}

function dayField(value) {
  if (value == null || value === '') throw httpError(400, 'La date de transaction est obligatoire.');
  let day = value;
  if (value instanceof Date) day = Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  if (!isDay(day)) throw httpError(400, 'La date de transaction doit être une date valide au format AAAA-MM-JJ.');
  if (day > todayInDouala()) throw httpError(400, 'La date de transaction ne peut pas être dans le futur.');
  return day;
}

/** Données écrivables, nettoyées et contrôlées (400 avec un message actionnable). */
function prepare(input, { creating }) {
  const data = Object.fromEntries(EDITABLE_FIELDS.filter((field) => field in input).map((field) => [field, input[field]]));
  const checks = (field) => field in data || creating;

  if (checks('vehicle_id')) {
    if (data.vehicle_id == null || data.vehicle_id === '') throw httpError(400, 'Le véhicule est obligatoire.');
    data.vehicle_id = positiveInt(data.vehicle_id);
    if (!data.vehicle_id) throw httpError(400, 'Véhicule invalide : sélectionnez un véhicule de la liste.');
  }
  if (checks('quantity_liters')) {
    data.quantity_liters = decimalField(data.quantity_liters, {
      required: 'La quantité (en litres) est obligatoire.',
      invalid: 'La quantité doit être un nombre de litres.',
      positive: 'La quantité doit être supérieure à 0 litre.',
      max: FUEL_MAX_LITERS,
      tooBig: (number) => `La quantité ne peut pas dépasser ${fr(FUEL_MAX_LITERS)} litres par transaction (saisie : ${fr(number)} L).`,
      decimals: 'La quantité accepte au plus 2 décimales.',
    });
  }
  if (checks('amount')) {
    data.amount = decimalField(data.amount, {
      required: 'Le montant est obligatoire.',
      invalid: 'Le montant doit être un nombre.',
      positive: 'Le montant doit être supérieur à 0 FCFA.',
      max: FUEL_MAX_AMOUNT,
      tooBig: () => 'Le montant est trop élevé.',
      decimals: 'Le montant accepte au plus 2 décimales.',
    });
  }
  if (checks('mileage')) {
    if (data.mileage == null || data.mileage === '') {
      throw httpError(400, 'Le kilométrage est obligatoire : il sert au calcul du coût au kilomètre et de la consommation.');
    }
    const mileage = typeof data.mileage === 'number' || typeof data.mileage === 'string' ? Number(String(data.mileage).trim()) : NaN;
    if (!Number.isInteger(mileage) || mileage < 0) throw httpError(400, 'Le kilométrage doit être un nombre entier positif ou nul.');
    if (mileage > FUEL_MAX_MILEAGE) throw httpError(400, `Le kilométrage ne peut pas dépasser ${km(FUEL_MAX_MILEAGE)}.`);
    data.mileage = mileage;
  }
  if (checks('transaction_date')) data.transaction_date = dayField(data.transaction_date);
  if ('station' in data) {
    if (data.station != null && typeof data.station !== 'string') throw httpError(400, 'La station doit être un texte.');
    data.station = data.station?.trim() || null;
    if (data.station && data.station.length > FUEL_STATION_MAX_LENGTH) {
      throw httpError(400, `Le nom de la station ne doit pas dépasser ${FUEL_STATION_MAX_LENGTH} caractères.`);
    }
  }
  // Auteur : fourni par le contrôleur (utilisateur connecté), jamais modifiable ensuite.
  if (creating && positiveInt(input.created_by)) data.created_by = positiveInt(input.created_by);
  return data;
}

/**
 * Véhicule actif, ligne verrouillée jusqu'à la fin de la transaction : deux pleins saisis en
 * même temps pour le même véhicule passent l'un après l'autre devant le contrôle du compteur.
 */
async function lockVehicle(trx, vehicleId) {
  const vehicle = await trx('vehicles').where({ id: vehicleId }).whereNull('deleted_at').forUpdate().first();
  if (!vehicle) throw vehicleNotFound(vehicleId);
  return vehicle;
}

/**
 * Le compteur ne recule jamais : le kilométrage doit se placer entre le relevé le plus haut
 * des jours précédents et le plus bas des jours suivants (une saisie antérieure est donc
 * possible). Les pleins du même jour se rangent par kilométrage. 409 sinon.
 */
async function assertMileageInOrder(trx, { vehicleId, date, mileage, excludeId = null }) {
  const readings = () => {
    const query = trx(TABLE).where({ vehicle_id: vehicleId }).whereNull('deleted_at');
    if (excludeId) query.whereNot({ id: excludeId });
    return query;
  };

  const previous = await readings()
    .where('transaction_date', '<', date)
    .orderBy([
      { column: 'mileage', order: 'desc' },
      { column: 'id', order: 'desc' },
    ])
    .first('id', 'mileage', 'transaction_date');
  if (previous && mileage < Number(previous.mileage)) {
    throw httpError(
      409,
      `Kilométrage incohérent : ${km(mileage)} est inférieur au relevé du ${frDate(previous.transaction_date)} ` +
        `(${km(Number(previous.mileage))}). Le compteur d'un véhicule ne peut pas reculer.`
    );
  }

  const next = await readings()
    .where('transaction_date', '>', date)
    .orderBy([
      { column: 'mileage', order: 'asc' },
      { column: 'id', order: 'asc' },
    ])
    .first('id', 'mileage', 'transaction_date');
  if (next && mileage > Number(next.mileage)) {
    throw httpError(
      409,
      `Kilométrage incohérent : ${km(mileage)} dépasse le relevé du ${frDate(next.transaction_date)} ` +
        `(${km(Number(next.mileage))}), pourtant postérieur. Vérifiez la date ou le kilométrage.`
    );
  }
}

/** Le compteur de la fiche véhicule avance avec les pleins, sans jamais reculer. */
function advanceOdometer(trx, vehicleId, mileage) {
  return trx('vehicles')
    .where({ id: vehicleId })
    .whereNull('deleted_at')
    .where((qb) => qb.whereNull('mileage').orWhere('mileage', '<', mileage))
    .update({ mileage });
}

/** trx de l'appelant, sinon une transaction propre (les verrous n'ont de sens que dedans). */
function inTransaction(trx, work) {
  return trx ? work(trx) : db.transaction(work);
}

/**
 * Enregistre un plein. 400 donnée invalide, 404 véhicule inconnu ou supprimé,
 * 409 kilométrage incohérent avec l'historique du véhicule.
 * Le modèle contrôle lui-même ses données : il reste sûr appelé sans Joi.
 * @returns la transaction enrichie (coûts, anomalies), comme findById.
 */
async function create(input, trx = null) {
  const data = prepare(input, { creating: true });
  return inTransaction(trx, async (t) => {
    await lockVehicle(t, data.vehicle_id);
    await assertMileageInOrder(t, { vehicleId: data.vehicle_id, date: data.transaction_date, mileage: data.mileage });
    const [{ id }] = await t(TABLE).insert(data).returning('id');
    await advanceOdometer(t, data.vehicle_id, data.mileage);
    return findById(id, t);
  });
}

/** Valeur inchangée (les numeric reviennent de PostgreSQL en texte : « 99600.00 »). */
function unchanged(current, field, value) {
  if (NUMERIC_FIELDS.includes(field)) return current[field] != null && Number(current[field]) === value;
  return (current[field] ?? null) === value;
}

/**
 * Modification partielle (seuls les champs fournis), mêmes règles qu'à la création.
 * Le compteur est revérifié si le véhicule, la date ou le kilométrage change, en excluant
 * la transaction elle-même. Rien n'est écrit si aucune valeur ne change.
 * @returns la transaction enrichie, ou null si elle n'existe pas.
 */
async function update(id, input, trx = null) {
  return inTransaction(trx, async (t) => {
    const current = await t(TABLE).where({ id }).whereNull('deleted_at').forUpdate().first();
    if (!current) return null;

    const data = prepare(input, { creating: false });
    Object.keys(data).forEach((field) => {
      if (unchanged(current, field, data[field])) delete data[field];
    });
    if (Object.keys(data).length === 0) return findById(id, t);

    const target = {
      vehicleId: data.vehicle_id ?? Number(current.vehicle_id),
      date: data.transaction_date ?? current.transaction_date,
      mileage: data.mileage ?? Number(current.mileage),
    };
    if (ODOMETER_FIELDS.some((field) => field in data)) {
      await lockVehicle(t, target.vehicleId);
      await assertMileageInOrder(t, { ...target, excludeId: id });
    }

    await t(TABLE).where({ id }).whereNull('deleted_at').update(data);
    if ('vehicle_id' in data || 'mileage' in data) await advanceOdometer(t, target.vehicleId, target.mileage);
    return findById(id, t);
  });
}

/**
 * Suppression logique : la ligne reste (deleted_at), hors des listes, des KPIs et du contrôle
 * du compteur. Le compteur de la fiche véhicule n'est pas ramené en arrière.
 * @returns la transaction supprimée, ou null si elle n'existe pas (ou plus).
 */
async function remove(id, trx = db) {
  const [deleted] = await trx(TABLE)
    .where({ id })
    .whereNull('deleted_at')
    .update({ deleted_at: trx.raw('CURRENT_TIMESTAMP') })
    .returning('*');
  return deleted ? toRecord(deleted) : null;
}

module.exports = {
  findAll,
  findById,
  create,
  update,
  remove,
  getStats,
  getStatsByVehicle,
  getLastMileage,
  detectAnomalies,
  getStations,
  exportRows,
};
