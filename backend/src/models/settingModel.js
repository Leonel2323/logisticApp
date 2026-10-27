const db = require('../config/db');

// Paramètres versionnés, en ajout seul (trigger) : une modification est une nouvelle version datée.
const TABLE = 'app_settings';
const COLUMNS = ['id', 'key', 'value', 'effective_from', 'created_by', 'created_at'];

const newestFirst = [
  { column: 'effective_from', order: 'desc' },
  { column: 'id', order: 'desc' },
];

/** Version en vigueur le jour `day` : la plus récente dont la date d'effet est atteinte. */
function findCurrent(key, day, trx = db) {
  return trx(TABLE).where({ key }).where('effective_from', '<=', day).orderBy(newestFirst).first(COLUMNS);
}

/** Version en vigueur de chaque paramètre. */
async function findAllCurrent(day, trx = db) {
  const { rows } = await trx.raw(
    `SELECT DISTINCT ON (key) ${COLUMNS.join(', ')} FROM ${TABLE}
     WHERE effective_from <= ? ORDER BY key, effective_from DESC, id DESC`,
    [day]
  );
  return rows;
}

/** Prochaine version programmée de chaque paramètre (date d'effet à venir), la dernière saisie l'emportant. */
async function findUpcoming(day, trx = db) {
  const { rows } = await trx.raw(
    `SELECT DISTINCT ON (key) ${COLUMNS.join(', ')} FROM ${TABLE}
     WHERE effective_from > ? ORDER BY key, effective_from ASC, id DESC`,
    [day]
  );
  return rows;
}

/** Toutes les versions d'un paramètre, la plus récente d'abord, avec le nom de leur auteur. */
function findHistory(key, trx = db) {
  return trx(`${TABLE} as s`)
    .leftJoin('users as u', 'u.id', 's.created_by')
    .where('s.key', key)
    .orderBy([
      { column: 's.effective_from', order: 'desc' },
      { column: 's.id', order: 'desc' },
    ])
    .select(COLUMNS.map((column) => `s.${column}`).concat('u.full_name as created_by_name'));
}

async function insert(data, trx = db) {
  const [row] = await trx(TABLE).insert(data).returning(COLUMNS);
  return row;
}

module.exports = { findCurrent, findAllCurrent, findUpcoming, findHistory, insert };
