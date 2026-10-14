const db = require('../config/db');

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
  'created_at',
  'updated_at',
];

function applyFilters(query, { role, is_active } = {}) {
  if (role) query.where('role', role);
  if (typeof is_active === 'boolean') query.where('is_active', is_active);
  return query;
}

async function findAll(filters = {}) {
  const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
  const limit = Number(filters.limit) > 0 ? Number(filters.limit) : 20;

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
module.exports = { findAll, findById, findByEmail, findPasswordHash, create, update, lockActiveAdmins };
