const db = require('../config/db');
const { pageOf, pagination, escapeLike } = require('../utils/pagination');
const { textKey } = require('../utils/textKey');

// Tiers payés pour le compte des clients. Une liste unique fonde l'homogénéité des natures : le nom est
// comparé sans casse ni accents (name_key unique), le NIU est unique, le code aussi.
const TABLE = 'third_parties';
const COLUMNS = ['id', 'code', 'name', 'kind', 'niu', 'active', 'created_by', 'created_at', 'updated_at'];
const CODE_PREFIX = 'TIE';
const CODE_DIGITS = 4;

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function applyFilters(query, { search, kind, active } = {}) {
  if (search) {
    const key = textKey(search);
    query.where((q) => {
      q.whereRaw('code ILIKE ?', [`%${escapeLike(search)}%`]);
      if (key) q.orWhereRaw('name_key LIKE ?', [`%${escapeLike(key)}%`]);
    });
  }
  if (kind) query.where({ kind });
  if (typeof active === 'boolean') query.where({ active });
  return query;
}

async function findPaginated(filters = {}) {
  const { page, limit, offset } = pageOf(filters);
  const [{ count }, data] = await Promise.all([
    applyFilters(db(TABLE), filters).count({ count: '*' }).first(),
    applyFilters(db(TABLE), filters).select(COLUMNS).orderBy([{ column: 'active', order: 'desc' }, 'name']).limit(limit).offset(offset),
  ]);
  return { data, pagination: pagination(page, limit, count) };
}

const findById = (id, trx = db) => trx(TABLE).where({ id }).first(COLUMNS);

/** Prochain code TIE000N (seuls les codes TIE + chiffres comptent). */
async function nextCode(trx) {
  const { rows } = await trx.raw(
    `SELECT COALESCE(MAX(substring(code FROM 4)::bigint), 0) AS max FROM ${TABLE} WHERE code ~ '^${CODE_PREFIX}[0-9]{1,9}$'`
  );
  return `${CODE_PREFIX}${String(Number(rows[0].max) + 1).padStart(CODE_DIGITS, '0')}`;
}

function normalize(data) {
  const payload = {};
  if ('name' in data) {
    payload.name = data.name.trim();
    payload.name_key = textKey(payload.name);
    if (!payload.name_key) throw httpError(400, 'Le nom du tiers doit contenir des lettres ou des chiffres.');
  }
  if ('kind' in data) payload.kind = data.kind;
  if ('niu' in data) payload.niu = data.niu || null;
  if ('active' in data) payload.active = data.active;
  if (data.code) payload.code = data.code;
  return payload;
}

// Ordre des contrôles : nom, code, NIU. excludeId : le tiers modifié ne se bloque pas lui-même.
async function assertAvailable(payload, excludeId, trx) {
  const others = () => {
    const query = trx(TABLE);
    if (excludeId) query.whereNot({ id: excludeId });
    return query;
  };
  if (payload.name_key) {
    const same = await others().where({ name_key: payload.name_key }).first('name');
    if (same) throw httpError(409, `Le tiers « ${same.name} » existe déjà.`);
  }
  if (payload.code && (await others().where({ code: payload.code }).first('id'))) {
    throw httpError(409, `Le code de tiers « ${payload.code} » est déjà utilisé.`);
  }
  if (payload.niu) {
    const same = await others().where({ niu: payload.niu }).first('name');
    if (same) throw httpError(409, `Le NIU ${payload.niu} est déjà attribué au tiers « ${same.name} ».`);
  }
}

async function create(data, actor, trx = db) {
  const payload = normalize(data);
  await assertAvailable(payload, null, trx);
  if (!payload.code) payload.code = await nextCode(trx);
  const [row] = await trx(TABLE)
    .insert({ ...payload, created_by: actor.id })
    .returning(COLUMNS);
  return row;
}

/** undefined si le tiers n'existe pas. Ordre : saisie (400), existence (404), unicité (409). */
async function update(id, data, trx = db) {
  const payload = normalize(data);
  if (!(await findById(id, trx))) return undefined;
  await assertAvailable(payload, id, trx);
  const [row] = await trx(TABLE).where({ id }).update(payload).returning(COLUMNS);
  return row;
}

/** Nombre de lignes supprimées. Un tiers utilisé est protégé par les clés étrangères (409). */
const remove = (id, trx = db) => trx(TABLE).where({ id }).del();

module.exports = { findPaginated, findById, nextCode, create, update, remove };
