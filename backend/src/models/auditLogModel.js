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

// Événements d'un compte qui le concernent directement (notifications du titulaire).
const ACCOUNT_EVENTS = ['user.password_reset', 'user.update'];

/**
 * Ce que d'autres ont fait sur le compte `userId` depuis le jour `since` (AAAA-MM-JJ, Douala),
 * le plus récent d'abord. Ses propres actions n'en font pas partie. Auteur : son nom seulement.
 */
async function findAccountEvents(userId, since) {
  return db(`${TABLE} as a`)
    .leftJoin('users as u', 'u.id', 'a.user_id')
    .where('a.resource', 'users')
    .where('a.resource_id', String(userId))
    .whereIn('a.action', ACCOUNT_EVENTS)
    .where((qb) => qb.whereNull('a.user_id').orWhere('a.user_id', '<>', userId))
    .whereRaw("a.created_at >= (?::date)::timestamp AT TIME ZONE 'Africa/Douala'", [since])
    .select('a.id', 'a.action', 'a.details', 'a.created_at', 'u.full_name as actor_name')
    .orderBy([
      { column: 'a.created_at', order: 'desc' },
      { column: 'a.id', order: 'desc' },
    ])
    .limit(50);
}

const BOOKING_CHANGES_LIMIT = 200;

/**
 * Modifications faites par d'autres comptes, depuis le jour `since` (Douala), sur les bookings
 * que `userId` a créés ou sans auteur connu (importés : chaque compte qui peut les lire est
 * prévenu), de la plus ancienne à la plus récente (fusion par booking dans notificationService).
 * Auteur : son nom seulement.
 */
function findBookingChanges(userId, since) {
  return db(`${TABLE} as a`)
    .join('bookings as b', 'a.resource_id', db.raw('b.id::text'))
    .leftJoin('users as u', 'u.id', 'a.user_id')
    .where('a.action', 'booking.update')
    .where((qb) => qb.where('b.created_by', userId).orWhereNull('b.created_by'))
    .where('a.user_id', '<>', userId)
    .whereRaw("a.created_at >= (?::date)::timestamp AT TIME ZONE 'Africa/Douala'", [since])
    .select('a.id', 'a.details', 'a.created_at', 'u.full_name as actor_name', 'b.id as booking_id', 'b.booking_number')
    .orderBy([
      { column: 'a.created_at', order: 'asc' },
      { column: 'a.id', order: 'asc' },
    ])
    .limit(BOOKING_CHANGES_LIMIT);
}

// Action de création de chaque ressource sans colonne « created_by » : son auteur est celui de
// cette entrée du journal (un enregistrement importé n'en a pas : pas d'auteur connu).
const CREATE_ACTIONS = { clients: 'client.create', vehicles: 'vehicle.create', drivers: 'driver.create' };

/**
 * Auteur d'un enregistrement d'après le journal (sa première entrée de création), dans la
 * transaction de l'action. → { user_id } ou undefined.
 */
function findCreator(resource, resourceId, trx = db) {
  return trx(TABLE)
    .select('user_id')
    .where({ resource, resource_id: String(resourceId), action: CREATE_ACTIONS[resource] })
    .orderBy('id', 'asc')
    .first();
}

// Changements signalés à l'auteur d'un enregistrement quand un autre compte les fait (les
// modifications de booking ont leur propre lecture, findBookingChanges).
const RECORD_EVENTS = [
  'container.update',
  'container.delete',
  'container.unprocess',
  'client.update',
  'client.delete',
  'vehicle.update',
  'vehicle.delete',
  'driver.update',
  'driver.delete',
  'fuel.update',
  'fuel.delete',
  'booking.delete',
];
const RECORD_EVENTS_LIMIT = 300;

/**
 * Ce que d'autres comptes ont fait, depuis le jour `since` (Douala), sur les enregistrements
 * créés par `userId` (auteur noté dans l'entrée : `details.created_by`) ou sans auteur connu
 * (`created_by: null` : importés, prévenant chaque compte qui peut les lire), du plus ancien au
 * plus récent (fusion par enregistrement dans notificationService). Une entrée antérieure au suivi
 * (sans `created_by`) n'est pas reprise. Auteur : son nom seulement.
 */
function findRecordEvents(userId, since) {
  return db(`${TABLE} as a`)
    .leftJoin('users as u', 'u.id', 'a.user_id')
    .whereIn('a.action', RECORD_EVENTS)
    .where((qb) =>
      qb.where(db.raw("a.details->>'created_by'"), String(userId)).orWhereRaw("jsonb_typeof(a.details->'created_by') = 'null'")
    )
    .where('a.user_id', '<>', userId)
    .whereRaw("a.created_at >= (?::date)::timestamp AT TIME ZONE 'Africa/Douala'", [since])
    .select('a.id', 'a.action', 'a.resource', 'a.resource_id', 'a.details', 'a.created_at', 'u.full_name as actor_name')
    .orderBy([
      { column: 'a.created_at', order: 'asc' },
      { column: 'a.id', order: 'asc' },
    ])
    .limit(RECORD_EVENTS_LIMIT);
}

// Ni modification ni suppression : le journal est en ajout seul (triggers en base).
module.exports = { insert, findAll, findAccountEvents, findBookingChanges, findCreator, findRecordEvents };
