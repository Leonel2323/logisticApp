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
  doualaToday,
  addDays,
  isRealDate,
  permitStatus,
} = require('../constants/drivers');
const { LEGACY_TRAILER_TYPE } = require('../constants/vehicles');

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

/** Chauffeur tel qu'exposé : nom complet et état du permis (jours restants) à la date du jour. */
function decorate(driver, today) {
  if (!driver) return null;
  return { ...driver, full_name: fullName(driver.first_name, driver.last_name), ...permitStatus(driver.permit_expiry, today) };
}

// ---------------------------------------------------------------------------
// Lecture
// ---------------------------------------------------------------------------

// Chaque chauffeur avec son véhicule actif (au plus un : index vehicles_driver_active_unique),
// pour que les écrans sachent avant l'envoi qui est déjà affecté. Tri par nom, stable.
async function findAll() {
  return db(`${TABLE} as d`)
    .leftJoin('vehicles as v', function joinActiveVehicle() {
      this.on('v.driver_id', '=', 'd.id').andOnNull('v.deleted_at');
    })
    .whereNull('d.deleted_at')
    .select('d.*', 'v.id as vehicle_id', 'v.plate_number as vehicle_plate')
    .orderBy([
      { column: 'd.last_name', order: 'asc' },
      { column: 'd.first_name', order: 'asc' },
      { column: 'd.id', order: 'asc' },
    ]);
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

function applyFilters(query, { status, permit_category, permit_status, has_vehicle, search } = {}, today) {
  if (status) query.where('d.status', status);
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
      .where('d.id', id)
      .select(...LIST_COLUMNS, ...counterColumns())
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

// KPI : les permis (expirés, bientôt expirés) ne concernent que les chauffeurs actifs ;
// un chauffeur inactif ne conduit pas.
async function getStats() {
  const today = doualaToday();
  const soon = addDays(today, EXPIRY_WARNING_DAYS);
  const [totals, categories] = await Promise.all([
    listQuery()
      .select(
        db.raw('count(*)::int AS total'),
        db.raw("count(*) FILTER (WHERE d.status = 'actif')::int AS active"),
        db.raw("count(*) FILTER (WHERE d.status = 'inactif')::int AS inactive"),
        db.raw("count(*) FILTER (WHERE d.status = 'actif' AND d.permit_expiry < ?)::int AS expired_permits", [today]),
        db.raw("count(*) FILTER (WHERE d.status = 'actif' AND d.permit_expiry BETWEEN ? AND ?)::int AS expiring_permits", [today, soon]),
        db.raw("count(*) FILTER (WHERE d.status = 'actif' AND d.permit_expiry IS NULL)::int AS without_permit"),
        db.raw('count(v.id)::int AS with_vehicle')
      )
      .first(),
    db(TABLE).whereNull('deleted_at').groupBy('permit_category').select('permit_category', db.raw('count(*)::int AS count')),
  ]);

  const byCategory = { ...zeros(PERMIT_CATEGORIES), none: 0 };
  categories.forEach((group) => {
    const key = group.permit_category ?? 'none';
    if (key in byCategory) byCategory[key] += Number(group.count);
  });

  const total = Number(totals.total);
  const withVehicle = Number(totals.with_vehicle);
  return {
    total,
    active: Number(totals.active),
    inactive: Number(totals.inactive),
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

  if (data.status === 'inactif') {
    const vehicle = await currentVehicle(trx, id);
    if (vehicle) {
      throw httpError(
        409,
        `${fullName(current.first_name, current.last_name)} conduit le véhicule ${vehicle.plate_number} : ` +
          'retirez-le de ce véhicule avant de le passer en « inactif ».'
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

    if (driver.status !== 'actif') {
      throw httpError(409, `${name} est inactif : réactivez-le avant de lui affecter un véhicule.`);
    }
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
  getMissions,
  getStats,
  getExpiringPermits,
  getExpiredPermits,
};
