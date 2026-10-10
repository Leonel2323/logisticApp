const db = require('../config/db');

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
async function assertClientExists(clientId) {
  const client = await db('clients').where({ id: clientId }).first();
  if (!client) throw notFoundError(`Le client #${clientId} n'existe pas.`);
}

// Bookings actifs avec leur statut calculé.
function activeBookings() {
  return db(`${TABLE} as b`).whereNull('b.deleted_at');
}

function applyFilters(query, { status, shipping_company, client_id, search } = {}) {
  if (status) query.whereRaw(`${STATUS_SQL} = ?`, [status]);
  if (shipping_company) query.where('b.shipping_company', shipping_company);
  if (client_id) query.where('b.client_id', client_id);
  if (search) {
    query.where((qb) => {
      qb.whereILike('b.booking_number', `%${search}%`).orWhereILike('b.shipping_company', `%${search}%`);
    });
  }
  return query;
}

async function findAll(filters = {}) {
  const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
  const limit = Number(filters.limit) > 0 ? Number(filters.limit) : 20;
  const offset = (page - 1) * limit;

  const countQuery = applyFilters(activeBookings(), filters).count({ count: '*' }).first();
  const dataQuery = applyFilters(activeBookings(), filters)
    .select('b.*', db.raw(`${STATUS_SQL} AS status`))
    .orderBy('b.created_at', 'desc')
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

async function findOne(id) {
  return activeBookings().where('b.id', id).select('b.*', db.raw(`${STATUS_SQL} AS status`)).first();
}

async function findById(id) {
  const booking = await findOne(id);
  if (!booking) return null;

  const containers = await db('containers').where({ booking_id: id }).select('*');
  return { ...booking, containers };
}

async function findByBookingNumber(booking_number, excludeId = null) {
  const query = db(TABLE).where({ booking_number });
  if (excludeId) query.whereNot({ id: excludeId });
  return query.first();
}

// Recherche groupée (import Excel). Comme findByBookingNumber, inclut les
// bookings supprimés : le numéro reste unique en base.
async function findByBookingNumbers(numbers) {
  if (numbers.length === 0) return [];
  return db(TABLE).whereIn('booking_number', numbers).select('*');
}

async function create(data) {
  const existing = await findByBookingNumber(data.booking_number);
  if (existing) {
    throw conflictError(`Le numéro de booking "${data.booking_number}" est déjà utilisé.`);
  }
  await assertClientExists(data.client_id);

  const [booking] = await db(TABLE).insert(data).returning('*');
  // Un booking qui vient d'être créé n'a aucun conteneur.
  return { ...booking, status: 'en_cours' };
}

async function update(id, data) {
  if (data.booking_number) {
    const existing = await findByBookingNumber(data.booking_number, id);
    if (existing) {
      throw conflictError(`Le numéro de booking "${data.booking_number}" est déjà utilisé.`);
    }
  }
  if (data.client_id) await assertClientExists(data.client_id);

  const [booking] = await db(TABLE).where({ id }).whereNull('deleted_at').update(data).returning('*');
  if (!booking) return null;
  // La date de fin peut changer le statut (retard) : on le recalcule.
  return findOne(id);
}

async function remove(id) {
  const booking = await db(TABLE).where({ id }).whereNull('deleted_at').first();
  if (!booking) return null;

  const { count } = await db('containers')
    .where({ booking_id: id, is_processed: false })
    .count({ count: '*' })
    .first();
  if (Number(count) > 0) {
    throw conflictError(`Impossible de supprimer cette réservation : ${count} conteneur(s) non traité(s).`);
  }

  await db(TABLE).where({ id }).update({ deleted_at: db.fn.now() });
  return booking;
}

async function listShippingCompanies() {
  const rows = await db(TABLE)
    .whereNull('deleted_at')
    .distinct('shipping_company')
    .orderBy('shipping_company');
  return rows.map((row) => row.shipping_company);
}

// Une ligne par type de conteneur (40FT, 20FT, 10FT — cf. CHECK containers_type_check),
// y compris les types sans conteneur (COUNT = 0) grâce au CROSS JOIN sur la liste
// des types. Aucune ligne si le booking n'existe pas ou est supprimé.
// Les dates sont formatées en SQL : node-pg convertirait une colonne `date` en
// objet Date local, décalé d'un jour une fois sérialisé en UTC.
async function getStats(id) {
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
      CROSS JOIN (VALUES ('40FT', 1), ('20FT', 2), ('10FT', 3)) AS t(type, position)
       LEFT JOIN containers ct ON ct.booking_id = b.id AND ct.type = t.type
      WHERE b.id = ? AND b.deleted_at IS NULL
      GROUP BY b.id, c.id, t.type, t.position
      ORDER BY t.position`,
    [id]
  );
  return rows;
}

module.exports = { findAll, findById, findByBookingNumber, findByBookingNumbers, create, update, remove, getStats, listShippingCompanies };
