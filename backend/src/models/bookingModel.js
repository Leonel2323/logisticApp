const db = require('../config/db');
const { BOOKING_NUMBER_SEQUENCE, formatBookingNumber } = require('../utils/bookingNumber');
const { CONTAINER_TYPES } = require('../constants/containers');

const TABLE = 'bookings';

// Statut calculé à partir des conteneurs et des dates (jamais saisi) :
// - cloture  : au moins un conteneur et tous traités (solde 0)
// - retard   : conteneurs restants et date de fin dépassée (heure de Douala)
// - en_cours : sinon (dont booking vide)
// `b` désigne la ligne de bookings ; la sous-requête est scalaire.
const STATUS_SQL = `(
  SELECT CASE
           WHEN COUNT(x.id) > 0 AND COUNT(x.id) FILTER (WHERE NOT x.is_processed) = 0 THEN 'cloture'
           WHEN COUNT(x.id) FILTER (WHERE NOT x.is_processed) > 0
                AND b.end_date < (now() AT TIME ZONE 'Africa/Douala')::date THEN 'retard'
           ELSE 'en_cours'
         END
    FROM containers x
   WHERE x.booking_id = b.id
)`;

function conflictError(message) {
  const err = new Error(message);
  err.status = 409;
  return err;
}

function notFoundError(message) {
  const err = new Error(message);
  err.status = 404;
  return err;
}

// Vérifie la FK avant écriture : sinon PostgreSQL rejette avec une erreur brute.
async function assertClientExists(clientId, trx = db) {
  const client = await trx('clients').where({ id: clientId }).first();
  if (!client) throw notFoundError(`Le client #${clientId} n'existe pas.`);
}

// Bookings actifs avec leur statut calculé.
function activeBookings(trx = db) {
  return trx(`${TABLE} as b`).whereNull('b.deleted_at');
}

// % et _ sont des jokers de LIKE : « ?search=_ » renverrait tous les bookings.
function escapeLike(text) {
  return text.replace(/[\\%_]/g, '\\$&');
}

// Liste : bookings actifs avec le client (nom affiché, recherche par nom).
function listedBookings() {
  return activeBookings().leftJoin('clients as c', 'c.id', 'b.client_id');
}

function applyFilters(query, { status, shipping_company, client_id, search } = {}) {
  if (status) query.whereRaw(`${STATUS_SQL} = ?`, [status]);
  if (shipping_company) query.where('b.shipping_company', shipping_company);
  if (client_id) query.where('b.client_id', client_id);
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    query.where((qb) => {
      qb.whereILike('b.booking_number', pattern)
        .orWhereILike('b.shipping_company', pattern)
        .orWhereILike('c.name', pattern);
    });
  }
  return query;
}

async function findAll(filters = {}) {
  const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
  const limit = Number(filters.limit) > 0 ? Number(filters.limit) : 10;
  const offset = (page - 1) * limit;

  const countQuery = applyFilters(listedBookings(), filters).count({ count: '*' }).first();
  const dataQuery = applyFilters(listedBookings(), filters)
    .select('b.*', db.raw(`${STATUS_SQL} AS status`), 'c.name as client_name', 'c.code as client_code')
    .orderBy('b.created_at', 'desc')
    // Départage : sans clé unique, LIMIT/OFFSET peut répéter ou sauter une ligne
    // entre deux pages (nombreux bookings importés à la même seconde).
    .orderBy('b.id', 'desc')
    .limit(limit)
    .offset(offset);

  const [{ count }, data] = await Promise.all([countQuery, dataQuery]);
  const total = Number(count);

  return {
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
}

// Un booking actif, son statut calculé et son client (nom affiché dans les sélecteurs).
async function findOne(id, trx = db) {
  return activeBookings(trx)
    .leftJoin('clients as c', 'c.id', 'b.client_id')
    .where('b.id', id)
    .select('b.*', db.raw(`${STATUS_SQL} AS status`), 'c.name as client_name', 'c.code as client_code')
    .first();
}

async function findById(id) {
  const booking = await findOne(id);
  if (!booking) return null;

  const containers = await db('containers').where({ booking_id: id }).select('*');
  return { ...booking, containers };
}

async function findByBookingNumber(booking_number, excludeId = null, trx = db) {
  const query = trx(TABLE).where({ booking_number });
  if (excludeId) query.whereNot({ id: excludeId });
  return query.first();
}

// Recherche groupée (import Excel). Comme findByBookingNumber, inclut les
// bookings supprimés : le numéro reste unique en base.
async function findByBookingNumbers(numbers) {
  if (numbers.length === 0) return [];
  return db(TABLE).whereIn('booking_number', numbers).select('*');
}

// trx : transaction de l'appelant (journal d'audit) ; par défaut, la connexion.
// Garde-fou : la séquence avance d'un cran par numéro déjà pris ; une suite de
// mille numéros occupés trahirait une incohérence plutôt qu'un hasard.
const MAX_NUMBER_ATTEMPTS = 1000;

// Prochain numéro BKnnnn libre, tiré de la séquence dédiée (atomique : pas de
// doublon entre créations simultanées). Un numéro déjà pris — par un booking
// importé ou supprimé — est sauté.
async function generateBookingNumber(trx = db) {
  for (let attempt = 0; attempt < MAX_NUMBER_ATTEMPTS; attempt += 1) {
    // eslint-disable-next-line no-await-in-loop
    const { rows } = await trx.raw('SELECT nextval(?::regclass) AS value', [BOOKING_NUMBER_SEQUENCE]);
    const number = formatBookingNumber(Number(rows[0].value));
    // eslint-disable-next-line no-await-in-loop
    if (!(await findByBookingNumber(number, null, trx))) return number;
  }
  throw new Error('Aucun numéro de booking libre trouvé dans la séquence.');
}

// Sans numéro (création dans l'application) : numéro BKnnnn attribué.
// Avec numéro (import Excel) : numéro conservé, unicité vérifiée.
async function create(data, trx = db) {
  if (data.booking_number) {
    const existing = await findByBookingNumber(data.booking_number, null, trx);
    if (existing) {
      throw conflictError(`Le numéro de booking "${data.booking_number}" est déjà utilisé.`);
    }
  }
  // Client vérifié avant de tirer un numéro : un refus ne consomme pas la séquence.
  await assertClientExists(data.client_id, trx);
  const bookingNumber = data.booking_number || (await generateBookingNumber(trx));

  const [booking] = await trx(TABLE).insert({ ...data, booking_number: bookingNumber }).returning('*');
  // Un booking qui vient d'être créé n'a aucun conteneur.
  return { ...booking, status: 'en_cours' };
}

function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

// "2026-05-01" ou Date (Joi) → "2026-05-01", comparable en texte.
function isoDay(value) {
  if (value == null || value === '') return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

// Modification partielle des dates : la nouvelle valeur est comparée à celle
// restée en base (aucune contrainte SQL ne garantit fin ≥ début).
async function assertDatesConsistent(id, data, trx) {
  const current = await trx(TABLE)
    .where({ id })
    .whereNull('deleted_at')
    .select(db.raw("to_char(start_date, 'YYYY-MM-DD') AS start_date"), db.raw("to_char(end_date, 'YYYY-MM-DD') AS end_date"))
    .first();
  if (!current) return false;
  const start = isoDay('start_date' in data ? data.start_date : current.start_date);
  const end = isoDay('end_date' in data ? data.end_date : current.end_date);
  if (start && end && end < start) {
    throw badRequest('La date de fin doit être postérieure ou égale à la date de début.');
  }
  return true;
}

async function update(id, data, trx = db) {
  if (('start_date' in data || 'end_date' in data) && !(await assertDatesConsistent(id, data, trx))) {
    return null;
  }
  if (data.booking_number) {
    const existing = await findByBookingNumber(data.booking_number, id, trx);
    if (existing) {
      throw conflictError(`Le numéro de booking "${data.booking_number}" est déjà utilisé.`);
    }
  }
  if (data.client_id) await assertClientExists(data.client_id, trx);

  const [booking] = await trx(TABLE).where({ id }).whereNull('deleted_at').update(data).returning('*');
  if (!booking) return null;
  // La date de fin peut changer le statut (retard) : on le recalcule.
  return findOne(id, trx);
}

async function remove(id, trx = db) {
  const booking = await trx(TABLE).where({ id }).whereNull('deleted_at').first();
  if (!booking) return null;

  const { count } = await trx('containers')
    .where({ booking_id: id, is_processed: false })
    .count({ count: '*' })
    .first();
  if (Number(count) > 0) {
    throw conflictError(`Impossible de supprimer cette réservation : ${count} conteneur(s) non traité(s).`);
  }

  await trx(TABLE).where({ id }).update({ deleted_at: db.fn.now() });
  return booking;
}

async function listShippingCompanies() {
  const rows = await db(TABLE)
    .whereNull('deleted_at')
    .distinct('shipping_company')
    .orderBy('shipping_company');
  return rows.map((row) => row.shipping_company);
}

// Une ligne par type de conteneur (CONTAINER_TYPES, dans cet ordre — cf. CHECK
// containers_type_check), y compris les types sans conteneur (COUNT = 0) grâce au
// CROSS JOIN sur la liste des types, passée en paramètres comme l'id.
// Aucune ligne si le booking n'existe pas ou est supprimé.
// Les dates sont formatées en SQL : node-pg convertirait une colonne `date` en
// objet Date local, décalé d'un jour une fois sérialisé en UTC.
async function getStats(id) {
  const typeRows = CONTAINER_TYPES.map(() => '(?::varchar, ?::int)').join(', ');
  const typeBindings = CONTAINER_TYPES.flatMap((type, index) => [type, index + 1]);
  const { rows } = await db.raw(
    `SELECT b.id,
            b.booking_number,
            b.shipping_company,
            ${STATUS_SQL} AS status,
            to_char(b.start_date, 'YYYY-MM-DD') AS start_date,
            to_char(b.end_date, 'YYYY-MM-DD') AS end_date,
            b.end_date < (now() AT TIME ZONE 'Africa/Douala')::date AS is_past_end_date,
            c.id AS client_id,
            c.name AS client_name,
            t.type,
            COUNT(ct.id)::int AS qte_bk,
            COUNT(ct.id) FILTER (WHERE ct.is_processed)::int AS qte_enl
       FROM bookings b
       LEFT JOIN clients c ON c.id = b.client_id
      CROSS JOIN (VALUES ${typeRows}) AS t(type, position)
       LEFT JOIN containers ct ON ct.booking_id = b.id AND ct.type = t.type
      WHERE b.id = ? AND b.deleted_at IS NULL
      GROUP BY b.id, c.id, t.type, t.position
      ORDER BY t.position`,
    [...typeBindings, id]
  );
  return rows;
}

const LIST_STATUSES = Object.freeze(['en_cours', 'retard', 'cloture']);

/**
 * Indicateurs de la liste (cartes de filtrage) : bookings actifs par statut calculé, comme
 * la liste, et conteneurs restant à traiter (dont ceux des bookings en retard).
 * Une seule requête : statut et reste de chaque booking, puis regroupement.
 */
async function getListStats() {
  const perBooking = activeBookings()
    .select(
      db.raw(`${STATUS_SQL} AS status`),
      db.raw('(SELECT count(*) FROM containers x WHERE x.booking_id = b.id AND NOT x.is_processed) AS remaining')
    )
    .as('s');
  const rows = await db
    .from(perBooking)
    .groupBy('s.status')
    .select('s.status', db.raw('count(*)::int AS count'), db.raw('COALESCE(sum(s.remaining), 0)::int AS remaining'));

  const byStatus = Object.fromEntries(LIST_STATUSES.map((status) => [status, 0]));
  let total = 0;
  let remaining = 0;
  let late = 0;
  rows.forEach((row) => {
    total += Number(row.count);
    remaining += Number(row.remaining);
    if (row.status in byStatus) byStatus[row.status] = Number(row.count);
    if (row.status === 'retard') late = Number(row.remaining);
  });
  return { total, by_status: byStatus, remaining_containers: remaining, late_containers: late };
}

const LATE_LIMIT = 500;

/**
 * Bookings en retard (statut calculé « retard » : conteneurs restants, date de fin dépassée à
 * Douala), le plus en retard d'abord, avec le client et le nombre de conteneurs restants.
 * Sert aux notifications.
 */
async function findLate() {
  const rows = await listedBookings()
    .whereRaw(`${STATUS_SQL} = 'retard'`)
    .select(
      'b.id',
      'b.booking_number',
      'b.end_date',
      'c.name as client_name',
      db.raw('(SELECT count(*)::int FROM containers x WHERE x.booking_id = b.id AND NOT x.is_processed) AS remaining')
    )
    .orderBy([
      { column: 'b.end_date', order: 'asc' },
      { column: 'b.id', order: 'asc' },
    ])
    .limit(LATE_LIMIT);
  return rows.map((row) => ({ ...row, remaining: Number(row.remaining) }));
}

module.exports = {
  findLate,
  findAll,
  findOne,
  findById,
  findByBookingNumber,
  findByBookingNumbers,
  generateBookingNumber,
  create,
  update,
  remove,
  getStats,
  getListStats,
  listShippingCompanies,
};
