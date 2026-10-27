const db = require('../config/db');
const { ROLES } = require('../config/permissions');
const { escapeLike } = require('../utils/pagination');

const TABLE = 'users';

// Colonnes renvoyées hors authentification : jamais password_hash.
const PUBLIC_COLUMNS = [
  'id',
  'email',
  'full_name',
  'role',
  'is_active',
  'can_import',
  'must_change_password',
  'language',
  'created_at',
  'updated_at',
];

function applyFilters(query, { role, is_active, must_change_password, search } = {}) {
  if (role) query.where('role', role);
  if (typeof is_active === 'boolean') query.where('is_active', is_active);
  if (typeof must_change_password === 'boolean') query.where('must_change_password', must_change_password);
  if (search) {
    // Nom ou adresse e-mail, sans tenir compte de la casse ; % et _ cherchés tels quels.
    const pattern = `%${escapeLike(search)}%`;
    query.where((qb) => qb.whereRaw('full_name ILIKE ?', [pattern]).orWhereRaw('email ILIKE ?', [pattern]));
  }
  return query;
}

async function findAll(filters = {}) {
  const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
  const limit = Number(filters.limit) > 0 ? Number(filters.limit) : 10;

  const countQuery = applyFilters(db(TABLE), filters).count({ count: '*' }).first();
  const dataQuery = applyFilters(db(TABLE), filters)
    .select(PUBLIC_COLUMNS)
    .orderBy('full_name')
    .limit(limit)
    .offset((page - 1) * limit);

  const [{ count }, data] = await Promise.all([countQuery, dataQuery]);
  const total = Number(count);
  return { data, pagination: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) } };
}

/**
 * Indicateurs de la page Comptes (cartes de filtrage), sur tous les comptes : actifs,
 * désactivés, mot de passe temporaire à changer, import délégué, et nombre par rôle (chaque
 * rôle présent, même à zéro).
 */
async function getStats() {
  const totals = await db(TABLE).first(
    db.raw('count(*)::int AS total'),
    db.raw('count(*) FILTER (WHERE is_active)::int AS active'),
    db.raw('count(*) FILTER (WHERE NOT is_active)::int AS inactive'),
    db.raw('count(*) FILTER (WHERE must_change_password)::int AS temporary_password'),
    db.raw('count(*) FILTER (WHERE can_import)::int AS import_delegated')
  );
  const roles = await db(TABLE).select('role').count('* as count').groupBy('role');
  const byRole = Object.fromEntries(ROLES.map((role) => [role, 0]));
  roles.forEach(({ role, count }) => {
    if (role in byRole) byRole[role] = Number(count);
  });
  return {
    total: Number(totals?.total ?? 0),
    active: Number(totals?.active ?? 0),
    inactive: Number(totals?.inactive ?? 0),
    temporary_password: Number(totals?.temporary_password ?? 0),
    import_delegated: Number(totals?.import_delegated ?? 0),
    by_role: byRole,
  };
}

async function findById(id) {
  return db(TABLE).select(PUBLIC_COLUMNS).where({ id }).first();
}

// Lecture du hash : uniquement pour vérifier un mot de passe (login). Insensible à la casse.
async function findByEmail(email) {
  return db(TABLE).whereRaw('lower(email) = ?', [String(email).toLowerCase()]).first();
}

// Lecture du hash : uniquement pour vérifier le mot de passe actuel (changement de mot de passe).
async function findPasswordHash(id) {
  const row = await db(TABLE).select('password_hash').where({ id }).first();
  return row?.password_hash;
}

async function create(data, trx = db) {
  const [user] = await trx(TABLE).insert(data).returning(PUBLIC_COLUMNS);
  return user;
}

async function update(id, data, trx = db) {
  const [user] = await trx(TABLE).where({ id }).update(data).returning(PUBLIC_COLUMNS);
  return user;
}

/**
 * Verrouille les comptes admin actifs (SELECT … FOR UPDATE) dans la transaction et renvoie
 * leurs ids : deux admins ne peuvent pas se retirer mutuellement le dernier accès admin.
 */
async function lockActiveAdmins(trx) {
  const rows = await trx(TABLE).select('id').where({ role: 'admin', is_active: true }).forUpdate();
  return rows.map((row) => row.id);
}

// Pas de suppression : un compte se désactive (is_active), pour garder l'historique.
module.exports = { findAll, getStats, findById, findByEmail, findPasswordHash, create, update, lockActiveAdmins };
