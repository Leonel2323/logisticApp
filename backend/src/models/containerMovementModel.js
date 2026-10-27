const db = require('../config/db');

// Historique des conteneurs, en lecture seule ici. Un mouvement naît d'un traitement
// (containerModel.markAsProcessed) et ne change que par son annulation
// (containerModel.cancelProcessing) ; la base refuse toute autre écriture (trigger).
const TABLE = 'container_movements';

// Véhicule, chauffeur et utilisateurs nommés par colonnes choisies : jamais users.*
// (password_hash).
const NAMED_COLUMNS = [
  'm.*',
  'v.plate_number as vehicle_plate',
  'd.first_name as driver_first_name',
  'd.last_name as driver_last_name',
  'u.full_name as user_full_name',
  'cu.full_name as cancelled_by_full_name',
];

const MOST_RECENT_FIRST = [
  { column: 'm.movement_datetime', order: 'desc' },
  { column: 'm.id', order: 'desc' },
];

function namedQuery() {
  return db(`${TABLE} as m`)
    .leftJoin('vehicles as v', 'v.id', 'm.vehicle_id')
    .leftJoin('drivers as d', 'd.id', 'm.driver_id')
    .leftJoin('users as u', 'u.id', 'm.user_id')
    .leftJoin('users as cu', 'cu.id', 'm.cancelled_by')
    .select(...NAMED_COLUMNS);
}

// Prénom + nom du chauffeur en un champ, sans les colonnes intermédiaires.
function withDriverName({ driver_first_name: first, driver_last_name: last, ...movement }) {
  return { ...movement, driver_name: [first, last].filter(Boolean).join(' ') || null };
}

function applyFilters(query, { container_id, movement_type, is_cancelled } = {}) {
  if (container_id) query.where('m.container_id', container_id);
  if (movement_type) query.where('m.movement_type', movement_type);
  if (is_cancelled === true) query.whereNotNull('m.cancelled_at');
  if (is_cancelled === false) query.whereNull('m.cancelled_at');
  return query;
}

/** Liste paginée de tous les mouvements (GET /container-movements), le plus récent d'abord. */
async function findAll(filters = {}) {
  const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
  const limit = Number(filters.limit) > 0 ? Number(filters.limit) : 10;
  const offset = (page - 1) * limit;

  const countQuery = applyFilters(db(`${TABLE} as m`), filters).count({ count: '*' }).first();
  const dataQuery = applyFilters(namedQuery(), filters)
    .leftJoin('containers as c', 'c.id', 'm.container_id')
    .select('c.container_number')
    .orderBy(MOST_RECENT_FIRST)
    .limit(limit)
    .offset(offset);

  const [{ count }, rows] = await Promise.all([countQuery, dataQuery]);
  const total = Number(count);

  return {
    data: rows.map(withDriverName),
    pagination: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) },
  };
}

async function findById(id) {
  const row = await namedQuery()
    .leftJoin('containers as c', 'c.id', 'm.container_id')
    .select('c.container_number')
    .where('m.id', id)
    .first();
  return row ? withDriverName(row) : null;
}

/** Historique d'un conteneur (fiche et GET /containers/:id/movements), le plus récent d'abord. */
async function findByContainerId(containerId) {
  const rows = await namedQuery().where('m.container_id', containerId).orderBy(MOST_RECENT_FIRST);
  return rows.map(withDriverName);
}

/**
 * Véhicule et chauffeur d'un mouvement, pour son rapport : plaque, semi-remorque et type ; nom, téléphone
 * complet (E.164) et permis. Colonnes choisies une à une. { vehicle: null, driver: null } sans l'un ni l'autre.
 */
async function findParties(movementId) {
  const row = await db(`${TABLE} as m`)
    .leftJoin('vehicles as v', 'v.id', 'm.vehicle_id')
    .leftJoin('drivers as d', 'd.id', 'm.driver_id')
    .where('m.id', movementId)
    .first([
      'v.id as vehicle_id',
      'v.plate_number',
      'v.trailer_plate_number',
      'v.type as vehicle_type',
      'd.id as driver_id',
      'd.first_name',
      'd.last_name',
      'd.phone',
      'd.permit_number',
    ]);
  return {
    vehicle: row?.vehicle_id
      ? { id: row.vehicle_id, plate_number: row.plate_number, trailer_plate_number: row.trailer_plate_number ?? null, type: row.vehicle_type }
      : null,
    driver: row?.driver_id
      ? {
          id: row.driver_id,
          name: [row.first_name, row.last_name].filter(Boolean).join(' ') || null,
          phone: row.phone ?? null,
          permit_number: row.permit_number ?? null,
        }
      : null,
  };
}

/** Mission du véhicule ouverte par un mouvement de sortie : dates, qui l'a terminée, état. null sans mission. */
async function findMission(movementId) {
  const mission = await db('vehicle_missions as vm')
    .leftJoin('users as u', 'u.id', 'vm.ended_by')
    .where('vm.movement_id', movementId)
    .first(['vm.id', 'vm.started_at', 'vm.ended_at', 'vm.cancelled_at', 'u.full_name as ended_by_full_name']);
  if (!mission) return null;
  const state = mission.cancelled_at ? 'cancelled' : mission.ended_at ? 'ended' : 'open';
  return { ...mission, state };
}

module.exports = { findAll, findById, findByContainerId, findParties, findMission };
