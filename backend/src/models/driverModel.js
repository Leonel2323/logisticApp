const db = require('../config/db');
const auditLogModel = require('./auditLogModel');
const { toE164, PHONE_EXAMPLES } = require('../utils/phone');
const { normalizePermitNumber } = require('../utils/permitNumber');
const { pageOf, pagination, escapeLike, fullName } = require('../utils/pagination');
const {
  DRIVER_STATUSES,
  DEFAULT_DRIVER_STATUS,
  PERMIT_CATEGORIES,
  PERMIT_NUMBER_PATTERN,
  EXPIRY_WARNING_DAYS,
  EXPIRY_ALERT_MAX_DAYS,
  EXPIRY_MAX_YEARS,
  DRIVER_STATUS_REASONS,
  AUTO_STATUS_REASON,
  REASONS_REQUIRING_NOTE,
  STATUS_NOTE_MIN,
  STATUS_NOTE_MAX,
  RETURN_MAX_DAYS,
  doualaToday,
  addDays,
  isRealDate,
  permitStatus,
  effectiveStatus,
} = require('../constants/drivers');
const { LEGACY_TRAILER_TYPE } = require('../constants/vehicles');
const { drivingRefusal, REASON_LABELS } = require('../utils/driverEligibility');

const TABLE = 'drivers';

// Un chauffeur supprimé garde sa ligne (deleted_at) : l'historique des missions reste nommé.
// Toutes les lectures et écritures de ce modèle ne voient que les chauffeurs actifs.

// Champs qu'une création ou une modification peut écrire ; le reste (id, deleted_at…) est ignoré.
const EDITABLE_FIELDS = [
  'first_name',
  'last_name',
  'phone',
  'email',
  'permit_number',
  'permit_category',
  'permit_expiry',
  'status',
];
const NAME_FIELDS = { first_name: 'Le prénom', last_name: 'Le nom' };
const PERMIT_LABELS = {
  permit_number: 'Le numéro de permis',
  permit_category: 'La catégorie du permis',
  permit_expiry: "La date d'expiration du permis",
};
const NAME_MIN = 2;
const NAME_MAX = 100;
const EMAIL_MAX = 255;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RECENT_MISSIONS = 5;

// Contraintes uniques partielles (migration 20261018000001 pour le permis, 20261017000001
// pour « un chauffeur, un seul véhicule actif »).
const PERMIT_UNIQUE = 'drivers_permit_number_active_unique';
const DRIVER_UNIQUE = 'vehicles_driver_active_unique';

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

const permitTaken = (number, holder) =>
  httpError(
    409,
    holder
      ? `Le numéro de permis « ${number} » est déjà attribué à ${fullName(holder.first_name, holder.last_name)}.`
      : `Le numéro de permis « ${number} » est déjà attribué à un autre chauffeur.`
  );
const vehicleNotFound = (id) => httpError(404, `Le véhicule #${id} n'existe pas.`);
const frDate = (date) => date.split('-').reverse().join('/');

// Téléphone stocké au format international E.164 (+237699001122), comme pour les
// clients (contrainte drivers_phone_e164_check) ; une saisie illisible est refusée
// (400) plutôt que tronquée, une chaîne vide devient null.
function normalizeContacts(data) {
  const result = { ...data };
  if (typeof result.phone === 'string') {
    const raw = result.phone.trim();
    if (!raw) result.phone = null;
    else {
      const phone = toE164(raw);
      if (!phone) throw httpError(400, `Numéro de téléphone invalide : "${raw}". Formats acceptés : ${PHONE_EXAMPLES}.`);
      result.phone = phone;
    }
  }
  if (typeof result.email === 'string') result.email = result.email.trim() || null;
  return result;
}

/**
 * Chauffeur tel qu'exposé : nom complet, état du permis (jours restants) et statut réel à la date du
 * jour — un permis échu le met hors service (`status_reason` « permis_expire », `status_auto`).
 */
function decorate(driver, today) {
  if (!driver) return null;
  return {
    ...driver,
    full_name: fullName(driver.first_name, driver.last_name),
    ...permitStatus(driver.permit_expiry, today),
    ...effectiveStatus(driver, today),
  };
}

// Statut réel en SQL, même règle que effectiveStatus : en service = statut posé « actif » et permis
// non échu (le jour de l'échéance compte encore).
function whereInService(query, today) {
  return query.where('d.status', 'actif').where((qb) => qb.whereNull('d.permit_expiry').orWhere('d.permit_expiry', '>=', today));
}
function whereOutOfService(query, today) {
  return query.where((qb) => qb.where('d.status', 'inactif').orWhere('d.permit_expiry', '<', today));
}
function whereReason(query, reason, today) {
  if (reason === AUTO_STATUS_REASON) return query.where('d.status', 'actif').where('d.permit_expiry', '<', today);
  return query.where('d.status', 'inactif').where('d.status_reason', reason);
}

// ---------------------------------------------------------------------------
// Lecture
// ---------------------------------------------------------------------------

// Chaque chauffeur avec son véhicule actif (au plus un : index vehicles_driver_active_unique),
// pour que les écrans sachent avant l'envoi qui est déjà affecté — et, pour une sortie, si ce
// véhicule peut partir (type, statut). Statut réel compris : un chauffeur hors service n'est proposé
// par aucun sélecteur. Tri par nom, stable.
async function findAll() {
  const today = doualaToday();
  const rows = await db(`${TABLE} as d`)
    .leftJoin('vehicles as v', function joinActiveVehicle() {
      this.on('v.driver_id', '=', 'd.id').andOnNull('v.deleted_at');
    })
    .whereNull('d.deleted_at')
    .select('d.*', 'v.id as vehicle_id', 'v.plate_number as vehicle_plate', 'v.type as vehicle_type', 'v.status as vehicle_status')
    .orderBy([
      { column: 'd.last_name', order: 'asc' },
      { column: 'd.first_name', order: 'asc' },
      { column: 'd.id', order: 'asc' },
    ]);
  return rows.map((row) => decorate(row, today));
}

// Chauffeur (d) et son véhicule actif (v) : jointure 1-1, le décompte reste celui des chauffeurs.
function listQuery() {
  return db(`${TABLE} as d`)
    .leftJoin('vehicles as v', function joinActiveVehicle() {
      this.on('v.driver_id', '=', 'd.id').andOnNull('v.deleted_at');
    })
    .whereNull('d.deleted_at');
}

const LIST_COLUMNS = ['d.*', 'v.id as vehicle_id', 'v.plate_number as vehicle_plate', 'v.type as vehicle_type', 'v.status as vehicle_status'];

// Une mission est un mouvement de conteneur non annulé ; tout mouvement, même annulé,
// fait partie de l'historique et interdit la suppression (l'écran le dit avant).
// Construites à l'appel : le modèle se charge sans connexion (tests qui remplacent db).
const counterColumns = () => [
  db.raw('(SELECT count(*)::int FROM container_movements m WHERE m.driver_id = d.id AND m.cancelled_at IS NULL) AS missions_count'),
  db.raw('(SELECT max(m.movement_datetime) FROM container_movements m WHERE m.driver_id = d.id AND m.cancelled_at IS NULL) AS last_mission_at'),
  db.raw('EXISTS (SELECT 1 FROM container_movements m WHERE m.driver_id = d.id) AS has_movements'),
];

/** Échéance du permis → bornes de la période (état « permit_status » demandé). */
function applyPermitStatus(query, status, today) {
  const soon = addDays(today, EXPIRY_WARNING_DAYS);
  if (status === 'expired') query.where('d.permit_expiry', '<', today);
  if (status === 'expiring') query.whereBetween('d.permit_expiry', [today, soon]);
  if (status === 'valid') query.where('d.permit_expiry', '>', soon);
  if (status === 'none') query.whereNull('d.permit_expiry');
}

function applyFilters(query, { status, status_reason, permit_category, permit_status, has_vehicle, search } = {}, today) {
  if (status === 'actif') whereInService(query, today);
  if (status === 'inactif') whereOutOfService(query, today);
  if (status_reason) whereReason(query, status_reason, today);
  if (permit_category) query.where('d.permit_category', permit_category);
  if (permit_status) applyPermitStatus(query, permit_status, today);
  if (has_vehicle === true) query.whereNotNull('v.id');
  if (has_vehicle === false) query.whereNull('v.id');
  if (typeof search === 'string' && search.trim()) {
    const text = search.trim();
    const pattern = `%${escapeLike(text)}%`;
    // Le permis est stocké sans espace, en majuscules ; une recherche faite seulement de
    // tirets ou d'espaces ne cherche pas dans le permis (le motif trouverait tous les chauffeurs).
    const permit = normalizePermitNumber(text);
    // Un numéro de téléphone se cherche par ses chiffres : « 699 00 » trouve +237699001122.
    const digits = text.replace(/\D/g, '');
    query.where((qb) => {
      qb.orWhereILike('d.first_name', pattern).orWhereILike('d.last_name', pattern).orWhereILike('d.email', pattern);
      if (/\s/.test(text)) {
        qb.orWhereRaw("concat_ws(' ', d.first_name, d.last_name) ILIKE ?", [pattern]).orWhereRaw(
          "concat_ws(' ', d.last_name, d.first_name) ILIKE ?",
          [pattern]
        );
      }
      if (/[A-Z0-9]/.test(permit)) qb.orWhereILike('d.permit_number', `%${escapeLike(permit)}%`);
      if (digits.length >= 3) qb.orWhereILike('d.phone', `%${digits}%`);
    });
  }
  return query;
}

/** Ligne SQL → chauffeur : colonnes du véhicule regroupées dans `vehicle`, compteurs en nombres. */
function toDriver(row, today) {
  const { vehicle_id: vehicleId, vehicle_plate: plate, vehicle_type: type, vehicle_status: vehicleStatus, ...driver } = row;
  const result = {
    ...decorate(driver, today),
    vehicle: vehicleId ? { id: vehicleId, plate_number: plate, type, status: vehicleStatus } : null,
  };
  if ('missions_count' in row) result.missions_count = Number(row.missions_count);
  return result;
}

async function findPage(filters = {}) {
  const today = doualaToday();
  const { page, limit, offset } = pageOf(filters);

  const countQuery = applyFilters(listQuery(), filters, today).count({ count: '*' }).first();
  // Départage par id : des chauffeurs importés ensemble partagent created_at,
  // et une page ne doit jamais répéter ni sauter une ligne.
  const dataQuery = applyFilters(listQuery(), filters, today)
    .select(...LIST_COLUMNS, ...counterColumns())
    .orderBy([
      { column: 'd.last_name', order: 'asc' },
      { column: 'd.first_name', order: 'asc' },
      { column: 'd.id', order: 'asc' },
    ])
    .limit(limit)
    .offset(offset);

  const [{ count }, rows] = await Promise.all([countQuery, dataQuery]);
  return { data: rows.map((row) => toDriver(row, today)), pagination: pagination(page, limit, count) };
}

// Missions : mouvements du chauffeur avec conteneur, booking, client effectif (celui du
// conteneur, sinon celui du booking), véhicule et auteur — jamais users.* (password_hash).
function missionsQuery(driverId) {
  return db('container_movements as m')
    .join('containers as c', 'c.id', 'm.container_id')
    .leftJoin('bookings as b', 'b.id', 'c.booking_id')
    .leftJoin('clients as cl', function joinEffectiveClient() {
      this.on(db.raw('cl.id = COALESCE(c.client_id, b.client_id)'));
    })
    .leftJoin('vehicles as v', 'v.id', 'm.vehicle_id')
    .leftJoin('users as u', 'u.id', 'm.user_id')
    .where('m.driver_id', driverId);
}

const MISSION_COLUMNS = [
  'm.id',
  'm.movement_type',
  'm.movement_datetime',
  'm.cancelled_at',
  'm.cancel_reason',
  'c.id as container_id',
  'c.container_number',
  'c.type as container_type',
  'c.state as container_state',
  'b.id as booking_id',
  'b.booking_number',
  'b.deleted_at as booking_deleted_at',
  'cl.id as client_id',
  'cl.name as client_name',
  'v.id as vehicle_id',
  'v.plate_number as vehicle_plate',
  'u.full_name as recorded_by_name',
];

function toMission(row) {
  return {
    id: row.id,
    movement_type: row.movement_type,
    movement_datetime: row.movement_datetime,
    is_cancelled: row.cancelled_at != null,
    cancelled_at: row.cancelled_at,
    cancel_reason: row.cancel_reason,
    container: { id: row.container_id, container_number: row.container_number, type: row.container_type, state: row.container_state },
    booking: row.booking_id
      ? { id: row.booking_id, booking_number: row.booking_number, is_deleted: row.booking_deleted_at != null }
      : null,
    client: row.client_id ? { id: row.client_id, name: row.client_name } : null,
    vehicle: row.vehicle_id ? { id: row.vehicle_id, plate_number: row.vehicle_plate } : null,
    recorded_by: row.recorded_by_name ?? null,
  };
}

function orderedMissions(driverId) {
  return missionsQuery(driverId)
    .select(...MISSION_COLUMNS)
    .orderBy([
      { column: 'm.movement_datetime', order: 'desc' },
      { column: 'm.id', order: 'desc' },
    ]);
}

async function findById(id) {
  const today = doualaToday();
  const [row, missions] = await Promise.all([
    listQuery()
      // Qui l'a mis hors service (ou remis en service) : son nom seulement, jamais users.*.
      .leftJoin('users as su', 'su.id', 'd.status_changed_by')
      .where('d.id', id)
      .select(...LIST_COLUMNS, 'su.full_name as status_changed_by_name', ...counterColumns())
      .first(),
    orderedMissions(id).limit(RECENT_MISSIONS),
  ]);
  if (!row) return null;
  return { ...toDriver(row, today), recent_missions: missions.map(toMission) };
}

function permitHolder(trx, number, excludeId = null) {
  const query = trx(TABLE).where({ permit_number: number }).whereNull('deleted_at');
  if (excludeId) query.whereNot({ id: excludeId });
  return query.first();
}

/** Chauffeur actif portant ce numéro de permis (saisie normalisée) ; sert à l'idempotence. */
async function findByPermitNumber(permit_number, trx = db) {
  return permitHolder(trx, normalizePermitNumber(permit_number));
}

async function getMissions(id, filters = {}) {
  const driver = await activeDriver(db, id);
  if (!driver) return null;

  const { page, limit, offset } = pageOf(filters);
  const [{ count }, rows] = await Promise.all([
    missionsQuery(id).count({ count: '*' }).first(),
    orderedMissions(id).limit(limit).offset(offset),
  ]);
  return { data: rows.map(toMission), pagination: pagination(page, limit, count) };
}

const zeros = (values) => Object.fromEntries(values.map((value) => [value, 0]));

// KPI au statut réel : un permis échu met hors service. « Permis expirés » compte tous les permis
// échus (même celui d'un chauffeur déjà arrêté pour un autre motif : à renouveler avant sa reprise) ;
// « expirent bientôt » ne concerne que les chauffeurs en service.
async function getStats() {
  const today = doualaToday();
  const soon = addDays(today, EXPIRY_WARNING_DAYS);
  const [totals, categories, reasons] = await Promise.all([
    listQuery()
      .select(
        db.raw('count(*)::int AS total'),
        db.raw("count(*) FILTER (WHERE d.status = 'actif' AND (d.permit_expiry IS NULL OR d.permit_expiry >= ?))::int AS active", [today]),
        db.raw("count(*) FILTER (WHERE d.status = 'inactif' OR d.permit_expiry < ?)::int AS inactive", [today]),
        db.raw('count(*) FILTER (WHERE d.permit_expiry < ?)::int AS expired_permits', [today]),
        db.raw("count(*) FILTER (WHERE d.status = 'actif' AND d.permit_expiry BETWEEN ? AND ?)::int AS expiring_permits", [today, soon]),
        db.raw("count(*) FILTER (WHERE d.status = 'actif' AND d.permit_expiry IS NULL)::int AS without_permit"),
        db.raw('count(v.id)::int AS with_vehicle')
      )
      .first(),
    db(TABLE).whereNull('deleted_at').groupBy('permit_category').select('permit_category', db.raw('count(*)::int AS count')),
    // Motif réel de chaque chauffeur hors service : celui d'un responsable, sinon le permis échu.
    db(TABLE)
      .whereNull('deleted_at')
      .where((qb) => qb.where('status', 'inactif').orWhere('permit_expiry', '<', today))
      .select(db.raw("CASE WHEN status = 'inactif' THEN status_reason ELSE 'permis_expire' END AS reason"), db.raw('count(*)::int AS count'))
      .groupByRaw('1'),
  ]);

  const byCategory = { ...zeros(PERMIT_CATEGORIES), none: 0 };
  categories.forEach((group) => {
    const key = group.permit_category ?? 'none';
    if (key in byCategory) byCategory[key] += Number(group.count);
  });
  const byReason = zeros([...DRIVER_STATUS_REASONS, AUTO_STATUS_REASON]);
  (reasons ?? []).forEach((group) => {
    if (group.reason in byReason) byReason[group.reason] += Number(group.count);
  });

  const total = Number(totals.total);
  const withVehicle = Number(totals.with_vehicle);
  return {
    total,
    active: Number(totals.active),
    inactive: Number(totals.inactive),
    by_reason: byReason,
    expired_permits: Number(totals.expired_permits),
    expiring_permits: Number(totals.expiring_permits),
    without_permit: Number(totals.without_permit),
    with_vehicle: withVehicle,
    without_vehicle: total - withVehicle,
    by_category: byCategory,
    expiring_days: EXPIRY_WARNING_DAYS,
    as_of: today,
  };
}

// Alertes : chauffeurs actifs dont l'échéance du permis est connue, la plus proche d'abord.
function alertsQuery() {
  return listQuery()
    .where('d.status', 'actif')
    .whereNotNull('d.permit_expiry')
    .select(...LIST_COLUMNS)
    .orderBy([
      { column: 'd.permit_expiry', order: 'asc' },
      { column: 'd.last_name', order: 'asc' },
      { column: 'd.id', order: 'asc' },
    ]);
}

/** Permis qui expirent d'ici `days` jours (aujourd'hui compris), du plus proche au plus lointain. */
async function getExpiringPermits(days = EXPIRY_WARNING_DAYS) {
  const delay = Number(days);
  if (!Number.isInteger(delay) || delay < 1 || delay > EXPIRY_ALERT_MAX_DAYS) {
    throw httpError(400, `Le délai doit être un nombre entier de jours compris entre 1 et ${EXPIRY_ALERT_MAX_DAYS}.`);
  }
  const today = doualaToday();
  const rows = await alertsQuery().whereBetween('d.permit_expiry', [today, addDays(today, delay)]);
  return rows.map((row) => toDriver(row, today));
}

/** Permis déjà expirés, le plus ancien d'abord. */
async function getExpiredPermits() {
  const today = doualaToday();
  const rows = await alertsQuery().where('d.permit_expiry', '<', today);
  return rows.map((row) => toDriver(row, today));
}

// ---------------------------------------------------------------------------
// Écriture — trx : transaction de l'appelant (journal d'audit) ; par défaut, la connexion.
// ---------------------------------------------------------------------------

function activeDriver(trx, id, { lock = false } = {}) {
  const query = trx(TABLE).where({ id }).whereNull('deleted_at');
  if (lock) query.forUpdate();
  return query.first();
}

const isBlank = (value) => value == null || (typeof value === 'string' && !value.trim());

function prepareNames(data, creating) {
  Object.entries(NAME_FIELDS).forEach(([field, label]) => {
    if (!creating && !(field in data)) return;
    const value = typeof data[field] === 'string' ? data[field].trim().replace(/\s+/g, ' ') : '';
    if (!value) throw httpError(400, `${label} est obligatoire.`);
    if (value.length < NAME_MIN) throw httpError(400, `${label} doit contenir au moins ${NAME_MIN} caractères.`);
    if (value.length > NAME_MAX) throw httpError(400, `${label} ne doit pas dépasser ${NAME_MAX} caractères.`);
    data[field] = value;
  });
}

function prepareEmail(data) {
  if (!('email' in data) || data.email == null) return;
  if (typeof data.email !== 'string') throw httpError(400, "L'adresse e-mail doit être une chaîne de caractères.");
  data.email = data.email.toLowerCase();
  if (data.email.length > EMAIL_MAX) throw httpError(400, `L'adresse e-mail ne doit pas dépasser ${EMAIL_MAX} caractères.`);
  if (!EMAIL_PATTERN.test(data.email)) throw httpError(400, `Adresse e-mail invalide : « ${data.email} ».`);
}

function preparePermitNumber(value) {
  const number = normalizePermitNumber(String(value));
  if (!PERMIT_NUMBER_PATTERN.test(number)) {
    throw httpError(
      400,
      `Numéro de permis invalide : « ${String(value).trim()} ». Il doit contenir 3 à 50 caractères : ` +
        'lettres, chiffres, « / » ou « - » (ex. CM-PL-000001) ; les espaces sont retirés automatiquement.'
    );
  }
  return number;
}

function preparePermitCategory(value) {
  const category = String(value).trim().toUpperCase();
  if (!PERMIT_CATEGORIES.includes(category)) {
    throw httpError(400, `Catégorie de permis invalide : « ${String(value).trim()} ». Valeurs acceptées : ${PERMIT_CATEGORIES.join(', ')}.`);
  }
  return category;
}

// La date doit exister et ne pas être échue ; seule une date saisie (ou modifiée) est contrôlée :
// corriger le nom d'un chauffeur dont le permis a expiré ne doit pas être bloqué.
function preparePermitExpiry(value, { current, today }) {
  const expiry = typeof value === 'string' ? value.trim() : value;
  if (!isRealDate(expiry)) {
    throw httpError(400, `Date d'expiration invalide : « ${String(value).trim()} ». Format attendu : AAAA-MM-JJ (ex. 2027-06-30).`);
  }
  if (current?.permit_expiry === expiry) return expiry;
  if (expiry < today) {
    throw httpError(400, `Ce permis est déjà expiré (le ${frDate(expiry)}) : saisissez la date d'expiration du permis en cours de validité.`);
  }
  const limit = `${Number(today.slice(0, 4)) + EXPIRY_MAX_YEARS}${today.slice(4)}`;
  if (expiry > limit) {
    throw httpError(400, `La date d'expiration (${frDate(expiry)}) est trop lointaine : vérifiez l'année (au plus ${EXPIRY_MAX_YEARS} ans).`);
  }
  return expiry;
}

function preparePermit(data, { creating, current, today }) {
  const prepares = {
    permit_number: preparePermitNumber,
    permit_category: preparePermitCategory,
    permit_expiry: (value) => preparePermitExpiry(value, { current, today }),
  };
  Object.keys(PERMIT_LABELS).forEach((field) => {
    if (!creating && !(field in data)) return;
    if (!isBlank(data[field])) {
      data[field] = prepares[field](data[field]);
      return;
    }
    // Un permis se remplace, il ne s'efface pas : seul un chauffeur resté sans permis peut le laisser vide.
    if (creating || current?.[field] != null) throw httpError(400, `${PERMIT_LABELS[field]} est obligatoire.`);
    delete data[field];
  });
}

/** Données écrivables, nettoyées et contrôlées (400 avec un message actionnable). */
function prepare(input, { creating, current = null, today }) {
  const picked = Object.fromEntries(EDITABLE_FIELDS.filter((field) => field in input).map((field) => [field, input[field]]));
  const data = normalizeContacts(picked);

  prepareNames(data, creating);
  prepareEmail(data);
  preparePermit(data, { creating, current, today });
  if (creating && data.status === undefined) data.status = DEFAULT_DRIVER_STATUS;
  if ('status' in data && !DRIVER_STATUSES.includes(data.status)) {
    throw httpError(400, `Statut invalide : « ${data.status ?? ''} ». Valeurs acceptées : ${DRIVER_STATUSES.join(', ')}.`);
  }
  // Une mise hors service garde toujours son motif : elle passe par setOutOfService, jamais par le formulaire.
  if (creating && data.status === 'inactif') {
    throw httpError(400, 'Un nouveau chauffeur est enregistré en service : mettez-le hors service ensuite depuis sa fiche, avec un motif.');
  }
  if (!creating && 'status' in data && data.status !== current.status) {
    throw httpError(400, 'Le statut se change avec « Mettre hors service » ou « Remettre en service » : le motif est enregistré.');
  }
  return data;
}

async function assertPermitFree(trx, number, excludeId = null) {
  const holder = await permitHolder(trx, number, excludeId);
  if (holder) throw permitTaken(number, holder);
}

/** Collision détectée par la base (écritures simultanées) → même message qu'à la vérification. */
function translateUniqueViolation(err, permitNumber) {
  if (err?.code !== '23505') return err;
  if (err.constraint === PERMIT_UNIQUE) return permitTaken(permitNumber);
  if (err.constraint === DRIVER_UNIQUE) {
    return httpError(409, "Ce chauffeur vient d'être affecté à un autre véhicule. Actualisez la page puis réessayez.");
  }
  return err;
}

const currentVehicle = (trx, driverId, { lock = false, excludeId = null } = {}) => {
  const query = trx('vehicles').where({ driver_id: driverId }).whereNull('deleted_at');
  if (excludeId) query.whereNot({ id: excludeId });
  if (lock) query.forUpdate();
  return query.select('id', 'plate_number', 'type', 'status').first();
};

// Le modèle contrôle lui-même ses données : un import les appellerait sans Joi.
async function create(input, trx = db) {
  const today = doualaToday();
  const data = prepare(input, { creating: true, today });
  await assertPermitFree(trx, data.permit_number);

  try {
    const [driver] = await trx(TABLE).insert(data).returning('*');
    return decorate(driver, today);
  } catch (err) {
    throw translateUniqueViolation(err, data.permit_number);
  }
}

async function update(id, input, trx = db) {
  const today = doualaToday();
  const current = await activeDriver(trx, id);
  if (!current) return null;

  const data = prepare(input, { creating: false, current, today });
  // Une valeur inchangée n'est pas réécrite (ni revérifiée : unicité, véhicule).
  Object.keys(data).forEach((field) => {
    if (data[field] === current[field]) delete data[field];
  });

  // La catégorie doit encore permettre de conduire le véhicule du chauffeur.
  if (data.permit_category) {
    const vehicle = await currentVehicle(trx, id);
    const refusal = vehicle && drivingRefusal({ ...current, ...data }, { vehicleType: vehicle.type, only: 'permit', today });
    if (refusal) {
      throw httpError(
        409,
        `${fullName(current.first_name, current.last_name)} conduit le véhicule ${vehicle.plate_number} : ` +
          `${refusal.charAt(0).toLowerCase()}${refusal.slice(1)} Retirez-le de ce véhicule ou corrigez la catégorie.`
      );
    }
  }
  if (data.permit_number) await assertPermitFree(trx, data.permit_number, id);
  if (Object.keys(data).length === 0) return decorate(current, today);

  try {
    const [driver] = await trx(TABLE).where({ id }).whereNull('deleted_at').update(data).returning('*');
    return decorate(driver, today) || null;
  } catch (err) {
    throw translateUniqueViolation(err, data.permit_number);
  }
}

/** trx de l'appelant, sinon une transaction propre (les verrous n'ont de sens que dedans). */
function inTransaction(trx, work) {
  return trx ? work(trx) : db.transaction(work);
}

/**
 * Suppression logique : deleted_at renseigné, la ligne reste pour que l'historique garde le
 * nom du chauffeur. Refusée (409) s'il conduit un véhicule ou figure dans des mouvements.
 * @returns le chauffeur supprimé, ou null s'il n'existe pas.
 */
async function remove(id, trx = null) {
  return inTransaction(trx, async (t) => {
    const driver = await activeDriver(t, id, { lock: true });
    if (!driver) return null;
    const name = fullName(driver.first_name, driver.last_name);

    const vehicle = await currentVehicle(t, id);
    if (vehicle) {
      throw httpError(409, `Impossible de supprimer ${name} : il conduit le véhicule ${vehicle.plate_number}. Retirez-le d'abord de ce véhicule.`);
    }
    const { movements } = await t('container_movements').where({ driver_id: id }).count({ movements: '*' }).first();
    if (Number(movements) > 0) {
      throw httpError(
        409,
        `Impossible de supprimer ${name} : il figure dans ${Number(movements)} mouvement(s) de conteneur, dont l'historique doit être conservé.`
      );
    }

    const [deleted] = await t(TABLE)
      .where({ id })
      .whereNull('deleted_at')
      .update({ deleted_at: t.raw('CURRENT_TIMESTAMP') })
      .returning('*');
    return deleted || null;
  });
}

/**
 * Affecte un véhicule (transaction ; véhicule puis chauffeur verrouillés, dans l'ordre de
 * vehicleModel.assignDriver pour qu'aucune affectation croisée ne se bloque).
 * 404 véhicule inconnu ; 409 chauffeur inactif, véhicule déjà conduit (par lui ou un autre),
 * chauffeur déjà affecté à un autre véhicule.
 * @returns le chauffeur avec son `vehicle`, ou null s'il n'existe pas.
 */
async function assignVehicle(id, vehicleId, trx = null) {
  return inTransaction(trx, async (t) => {
    if (!(await activeDriver(t, id))) return null;

    const vehicle = await t('vehicles').where({ id: vehicleId }).whereNull('deleted_at').forUpdate().first();
    if (!vehicle) throw vehicleNotFound(vehicleId);
    // Une ancienne remorque se rattache à son tracteur ; elle ne se conduit pas (comme vehicleModel).
    if (vehicle.type === LEGACY_TRAILER_TYPE) {
      throw httpError(409, 'Une remorque seule (ancien type) ne reçoit pas de chauffeur : rattachez-la au tracteur qui la tire.');
    }
    const driver = await activeDriver(t, id, { lock: true });
    if (!driver) return null;
    const name = fullName(driver.first_name, driver.last_name);

    // Hors service (motif choisi ou permis échu), ou permis qui ne permet pas ce véhicule.
    const refusal = drivingRefusal(driver, { vehicleType: vehicle.type });
    if (refusal) throw httpError(409, refusal);
    if (Number(vehicle.driver_id) === Number(id)) {
      throw httpError(409, `${name} est déjà affecté au véhicule ${vehicle.plate_number}.`);
    }
    if (vehicle.driver_id) {
      const other = await t(TABLE).where({ id: vehicle.driver_id }).first();
      throw httpError(
        409,
        `Le véhicule ${vehicle.plate_number} est déjà conduit par ${other ? fullName(other.first_name, other.last_name) : 'un autre chauffeur'}. ` +
          "Retirez-le du véhicule avant d'y affecter un autre chauffeur."
      );
    }
    const busy = await currentVehicle(t, id, { excludeId: vehicleId });
    if (busy) {
      throw httpError(409, `${name} conduit déjà le véhicule ${busy.plate_number}. Retirez-le de ce véhicule avant de l'affecter ici.`);
    }

    try {
      await t('vehicles').where({ id: vehicleId }).whereNull('deleted_at').update({ driver_id: id });
    } catch (err) {
      throw translateUniqueViolation(err, driver.permit_number);
    }
    return {
      ...decorate(driver, doualaToday()),
      vehicle: { id: vehicle.id, plate_number: vehicle.plate_number, type: vehicle.type, status: vehicle.status },
      previous_vehicle: null,
    };
  });
}

/**
 * Retire le véhicule du chauffeur (transaction, véhicule verrouillé). 409 s'il n'en conduit
 * aucun ou si le véhicule est en mission.
 * @returns le chauffeur avec `vehicle: null` et `previous_vehicle`, ou null s'il n'existe pas.
 */
async function unassignVehicle(id, trx = null) {
  return inTransaction(trx, async (t) => {
    // Seul le véhicule est verrouillé (même ordre que assignVehicle : pas d'interblocage).
    const driver = await activeDriver(t, id);
    if (!driver) return null;
    const name = fullName(driver.first_name, driver.last_name);

    const vehicle = await currentVehicle(t, id, { lock: true });
    if (!vehicle) throw httpError(409, `${name} n'a aucun véhicule affecté.`);
    if (vehicle.status === 'en_mission') {
      throw httpError(409, `Le véhicule ${vehicle.plate_number} est en mission : son chauffeur ne peut pas être retiré avant la fin de la mission.`);
    }

    await t('vehicles').where({ id: vehicle.id }).whereNull('deleted_at').update({ driver_id: null });
    return { ...decorate(driver, doualaToday()), vehicle: null, previous_vehicle: { id: vehicle.id, plate_number: vehicle.plate_number } };
  });
}

// ---------------------------------------------------------------------------
// Statut : mise hors service (avec motif) et remise en service
// ---------------------------------------------------------------------------

/** Motif, précision et retour prévu d'une mise hors service, nettoyés et contrôlés (400). */
function prepareOutOfService({ reason, note, until }, today) {
  if (isBlank(reason)) throw httpError(400, 'Le motif est obligatoire.');
  if (!DRIVER_STATUS_REASONS.includes(reason)) {
    const labels = DRIVER_STATUS_REASONS.map((value) => REASON_LABELS[value]).join(', ');
    throw httpError(400, `Motif invalide : « ${reason} ». Motifs possibles : ${labels}.`);
  }
  const details = typeof note === 'string' ? note.trim().replace(/\s+/g, ' ') : '';
  if (details.length > STATUS_NOTE_MAX) throw httpError(400, `La précision ne doit pas dépasser ${STATUS_NOTE_MAX} caractères.`);
  if (REASONS_REQUIRING_NOTE.includes(reason) && details.length < STATUS_NOTE_MIN) {
    throw httpError(400, `Précisez le motif « Autre » (${STATUS_NOTE_MIN} caractères au moins).`);
  }

  let returnDate = null;
  if (!isBlank(until)) {
    returnDate = String(until).trim();
    if (!isRealDate(returnDate)) throw httpError(400, `Date de retour prévu invalide : « ${returnDate} ». Format attendu : AAAA-MM-JJ.`);
    if (returnDate < today) {
      throw httpError(400, `Le retour prévu (${frDate(returnDate)}) est déjà passé : choisissez une date à partir du ${frDate(today)}.`);
    }
    if (returnDate > addDays(today, RETURN_MAX_DAYS)) throw httpError(400, `Le retour prévu (${frDate(returnDate)}) est trop lointain : deux ans au plus.`);
  }
  return { status_reason: reason, status_note: details || null, status_until: returnDate };
}

const statusTrace = (row) => ({ status: row.status, status_reason: row.status_reason ?? null });

/**
 * Met un chauffeur hors service avec son motif (congé, suspension…), une précision et un retour prévu
 * facultatifs ; un chauffeur déjà hors service voit son motif ou son retour prévu mis à jour. Il ne doit
 * plus conduire : s'il a un véhicule, `release_vehicle` l'en retire dans la même transaction (sinon 409),
 * jamais pendant une mission. Verrous : véhicule puis chauffeur, comme les affectations.
 * @returns le chauffeur (statut réel) avec `previous_vehicle` et `previous` (statut d'avant), ou null.
 */
async function setOutOfService(id, input, userId = null, trx = null) {
  return inTransaction(trx, async (t) => {
    const today = doualaToday();
    const driver = await activeDriver(t, id);
    if (!driver) return null;
    const name = fullName(driver.first_name, driver.last_name);
    const changes = prepareOutOfService(input ?? {}, today);

    const vehicle = await currentVehicle(t, id, { lock: true });
    if (vehicle) {
      if (vehicle.status === 'en_mission') {
        throw httpError(409, `${name} est en mission avec le véhicule ${vehicle.plate_number} : terminez la mission avant de le mettre hors service.`);
      }
      if (input?.release_vehicle !== true) {
        throw httpError(409, `${name} conduit le véhicule ${vehicle.plate_number} : retirez-le de ce véhicule pour le mettre hors service.`);
      }
      await t('vehicles').where({ id: vehicle.id }).whereNull('deleted_at').update({ driver_id: null });
    }

    const locked = await activeDriver(t, id, { lock: true });
    if (!locked) return null;
    // Affecté entre-temps (l'affectation tenait le verrou du chauffeur) : on ne l'arrête pas en silence.
    if (!vehicle && (await currentVehicle(t, id))) {
      throw httpError(409, `${name} vient d'être affecté à un véhicule. Actualisez la page puis réessayez.`);
    }

    const [row] = await t(TABLE)
      .where({ id })
      .whereNull('deleted_at')
      .update({ status: 'inactif', ...changes, status_changed_at: t.raw('CURRENT_TIMESTAMP'), status_changed_by: userId })
      .returning('*');
    return {
      ...decorate(row, today),
      vehicle: null,
      previous_vehicle: vehicle ? { id: vehicle.id, plate_number: vehicle.plate_number } : null,
      previous: statusTrace(locked),
    };
  });
}

/**
 * Remet en service un chauffeur arrêté par un responsable. Refusé (409) s'il est déjà en service ou si
 * son permis a expiré : le permis renouvelé s'enregistre d'abord (Modifier).
 * @returns le chauffeur (statut réel) avec `previous` (statut d'avant), ou null s'il n'existe pas.
 */
async function putBackInService(id, userId = null, trx = null) {
  return inTransaction(trx, async (t) => {
    const today = doualaToday();
    const driver = await activeDriver(t, id, { lock: true });
    if (!driver) return null;
    const name = fullName(driver.first_name, driver.last_name);

    if (driver.permit_expiry && driver.permit_expiry < today) {
      const expired = `Le permis de ${name} a expiré le ${frDate(driver.permit_expiry)} : enregistrez d'abord le permis renouvelé (Modifier)`;
      throw httpError(409, driver.status === 'inactif' ? `${expired} avant de le remettre en service.` : `${expired}, il sera alors remis en service.`);
    }
    if (driver.status !== 'inactif') throw httpError(409, `${name} est déjà en service.`);

    const [row] = await t(TABLE)
      .where({ id })
      .whereNull('deleted_at')
      .update({
        status: 'actif',
        status_reason: null,
        status_note: null,
        status_until: null,
        status_changed_at: t.raw('CURRENT_TIMESTAMP'),
        status_changed_by: userId,
      })
      .returning('*');
    return { ...decorate(row, today), previous: statusTrace(driver) };
  });
}

/**
 * Ligne telle qu'en base, relevée pour le journal d'audit (avant / après une modification, avant
 * une suppression), avec son auteur : celui de son entrée de création au journal (null pour un
 * enregistrement importé). null si absente.
 */
async function findForAudit(id, trx = db) {
  const row = await trx(TABLE).where({ id }).whereNull('deleted_at').first();
  if (!row) return null;
  const creator = await auditLogModel.findCreator('drivers', id, trx);
  return { ...row, created_by: creator?.user_id ?? null };
}

module.exports = {
  findForAudit,
  findAll,
  findPage,
  findById,
  findByPermitNumber,
  create,
  update,
  remove,
  assignVehicle,
  unassignVehicle,
  setOutOfService,
  putBackInService,
  getMissions,
  getStats,
  getExpiringPermits,
  getExpiredPermits,
};
