const db = require('../config/db');
const { CONTAINER_TYPES } = require('../constants/containers');
const { BOOKING_STATUSES } = require('../constants/bookings');

const TABLE = 'bookings';

// Jour courant à Douala (les dates de fin sont des jours locaux).
const TODAY_SQL = "(now() AT TIME ZONE 'Africa/Douala')::date";

// Quantités d'un booking `b` (sous-requêtes scalaires sur ses conteneurs) :
// - rattachés : conteneurs enregistrés sur le booking ;
// - enlevés   : conteneurs traités ;
// - prévus    : planned_quantity (QTE_BK) ; à défaut (bookings anciens ou importés), les
//   rattachés — comportement d'avant la quantité prévue, inchangé pour ces bookings ;
// - restants  : max(prévus, rattachés) − enlevés. Plus de rattachés que de prévus est une
//   incohérence signalée à l'écran, jamais corrigée en détachant des conteneurs.
const ATTACHED_SQL = '(SELECT count(*) FROM containers x WHERE x.booking_id = b.id)';
// Restants, agrégés sur les conteneurs `x` du booking (une seule lecture par expression).
const REMAINING_AGG = 'GREATEST(COALESCE(b.planned_quantity, 0), COUNT(x.id)) - COUNT(x.id) FILTER (WHERE x.is_processed)';
const REMAINING_SQL = `(SELECT ${REMAINING_AGG} FROM containers x WHERE x.booking_id = b.id)`;

// Statut calculé (jamais saisi), du plus prioritaire au moins prioritaire :
// - cloture    : au moins un conteneur, tous traités, et autant que prévu (restants = 0)
// - retard     : des conteneurs restent à enlever et la date de fin est dépassée (Douala)
// - en_cours   : le traitement a commencé : au moins un conteneur en cours (sorti, traitement non
//                terminé) ou déjà traité, sans que le booking soit clôturé ni en retard
// - en_attente : sinon, rien n'a commencé (booking à sa création, dont booking vide sans quantité prévue)
const STATUS_SQL = `(
  SELECT CASE
           WHEN COUNT(x.id) > 0 AND ${REMAINING_AGG} = 0 THEN 'cloture'
           WHEN ${REMAINING_AGG} > 0 AND b.end_date < ${TODAY_SQL} THEN 'retard'
           WHEN COUNT(x.id) FILTER (WHERE x.status IN ('en_cours', 'traite')) > 0 THEN 'en_cours'
           ELSE 'en_attente'
         END
    FROM containers x
   WHERE x.booking_id = b.id
)`;

// Jours écoulés depuis la date de fin (0 si elle n'est pas dépassée ou absente).
const DAYS_PAST_END_SQL = `GREATEST(COALESCE(${TODAY_SQL} - b.end_date, 0), 0)::int`;

// Colonnes calculées renvoyées avec un booking (liste et fiche).
function computedColumns(trx = db) {
  return [
    trx.raw(`${STATUS_SQL} AS status`),
    trx.raw(`${ATTACHED_SQL}::int AS attached_count`),
    trx.raw(`${DAYS_PAST_END_SQL} AS days_past_end`),
  ];
}

function conflictError(message) {
  const err = new Error(message);
  err.status = 409;
  return err;
}

function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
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
    .select('b.*', ...computedColumns(), 'c.name as client_name', 'c.code as client_code')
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
    .select('b.*', ...computedColumns(), 'c.name as client_name', 'c.code as client_code')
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

// Numéro saisi par l'utilisateur ou repris du fichier importé : jamais attribué ni incrémenté
// par l'application. Unicité vérifiée, bookings supprimés compris (le numéro reste réservé).
// trx : transaction de l'appelant (journal d'audit) ; par défaut, la connexion.
async function create(data, trx = db) {
  if (!data.booking_number) throw badRequest('Le numéro de booking est requis.');
  const existing = await findByBookingNumber(data.booking_number, null, trx);
  if (existing) {
    throw conflictError(`Le numéro de booking "${data.booking_number}" est déjà utilisé.`);
  }
  await assertClientExists(data.client_id, trx);

  const [booking] = await trx(TABLE).insert(data).returning('*');
  // Un booking qui vient d'être créé n'a aucun conteneur.
  return { ...booking, status: 'en_attente', attached_count: 0 };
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

// Champs dont l'ancienne valeur est gardée au journal (notification à l'auteur du booking).
const SNAPSHOT_FIELDS = Object.freeze(['booking_number', 'shipping_company', 'client_id', 'start_date', 'end_date', 'planned_quantity']);

/**
 * Valeurs enregistrées des champs donnés (dates en AAAA-MM-JJ), avant une modification.
 * null si le booking est introuvable ou supprimé.
 */
async function findSnapshot(id, fields, trx = db) {
  const wanted = SNAPSHOT_FIELDS.filter((field) => fields.includes(field));
  const columns = wanted.map((field) =>
    field.endsWith('_date') ? trx.raw(`to_char(${field}, 'YYYY-MM-DD') AS ${field}`) : field
  );
  const row = await trx(TABLE).where({ id }).whereNull('deleted_at').select('id', 'created_by', ...columns).first();
  return row ?? null;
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
  if (data.client_id) {
    await assertClientExists(data.client_id, trx);
    // Un dossier de facturation rattaché au booking est au nom de son client : le client ne change pas sous lui.
    const { count: files } = await trx('billing_files')
      .where({ booking_id: id })
      .whereNot({ status: 'annule' })
      .whereNot({ client_id: data.client_id })
      .count({ count: '*' })
      .first();
    if (Number(files) > 0) {
      throw conflictError(
        `Impossible de changer le client de cette réservation : ${files} dossier(s) de facturation non annulé(s) sont au nom d’un autre client.`
      );
    }
  }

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

  // Un dossier de facturation non annulé s'appuie sur ce booking (rattachement, conteneurs).
  const { count: files } = await trx('billing_files').where({ booking_id: id }).whereNot({ status: 'annule' }).count({ count: '*' }).first();
  if (Number(files) > 0) {
    throw conflictError(`Impossible de supprimer cette réservation : ${files} dossier(s) de facturation non annulé(s).`);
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
            b.end_date < ${TODAY_SQL} AS is_past_end_date,
            ${DAYS_PAST_END_SQL} AS days_past_end,
            b.planned_quantity,
            b.created_by,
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

const LIST_STATUSES = BOOKING_STATUSES;

/**
 * Indicateurs de la liste (cartes de filtrage) : bookings actifs par statut calculé, comme
 * la liste, et conteneurs restant à traiter (dont ceux des bookings en retard).
 * Une seule requête : statut et reste de chaque booking, puis regroupement.
 */
async function getListStats() {
  const perBooking = activeBookings()
    .select(
      db.raw(`${STATUS_SQL} AS status`),
      db.raw(`${REMAINING_SQL} AS remaining`)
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
      db.raw(`${REMAINING_SQL}::int AS remaining`)
    )
    .orderBy([
      { column: 'b.end_date', order: 'asc' },
      { column: 'b.id', order: 'asc' },
    ])
    .limit(LATE_LIMIT);
  return rows.map((row) => ({ ...row, remaining: Number(row.remaining) }));
}

module.exports = {
  // Expressions SQL (alias de table `b`) partagées avec le tableau de bord : une seule définition
  // du statut, du reste et des rattachés.
  STATUS_SQL,
  REMAINING_SQL,
  ATTACHED_SQL,
  findLate,
  findAll,
  findOne,
  findById,
  findByBookingNumber,
  findByBookingNumbers,
  findSnapshot,
  create,
  update,
  remove,
  getStats,
  getListStats,
  listShippingCompanies,
};
