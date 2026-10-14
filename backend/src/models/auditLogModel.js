const db = require('../config/db');

const TABLE = 'audit_logs';

/** Ajoute une entrée, dans la transaction de l'action quand elle est fournie. */
async function insert(entry, trx = db) {
  await trx(TABLE).insert({ ...entry, details: entry.details == null ? null : JSON.stringify(entry.details) });
}

// Bornes en journées entières à l'heure de Douala ; « to » est inclus.
function applyFilters(query, { user_id, action, resource, resource_id, from, to } = {}) {
  if (user_id) query.where('user_id', user_id);
  if (action) query.where('action', action);
  if (resource) query.where('resource', resource);
  if (resource_id) query.where('resource_id', resource_id);
  if (from) query.whereRaw("created_at >= (?::date)::timestamp AT TIME ZONE 'Africa/Douala'", [from]);
  if (to) query.whereRaw("created_at < (?::date + 1)::timestamp AT TIME ZONE 'Africa/Douala'", [to]);
  return query;
}

async function findAll(filters = {}) {
  const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
  const limit = Number(filters.limit) > 0 ? Number(filters.limit) : 50;

  const countQuery = applyFilters(db(TABLE), filters).count({ count: '*' }).first();
  const dataQuery = applyFilters(db(TABLE), filters)
    .select('*')
    .orderBy([{ column: 'created_at', order: 'desc' }, { column: 'id', order: 'desc' }])
    .limit(limit)
    .offset((page - 1) * limit);

  const [{ count }, data] = await Promise.all([countQuery, dataQuery]);
  const total = Number(count);
  return { data, pagination: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) } };
}

// Ni modification ni suppression : le journal est en ajout seul (triggers en base).
module.exports = { insert, findAll };
