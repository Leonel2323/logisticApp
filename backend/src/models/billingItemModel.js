const db = require('../config/db');
const { pageOf, pagination, escapeLike } = require('../utils/pagination');
const { textKey } = require('../utils/textKey');
const { toAmount } = require('../services/billingMath');
const { facetCounts } = require('../utils/facetCounts');
const { NATURES } = require('../constants/billing');
const { assertCoherent, assertUnlockedChange } = require('../services/billingItemRules');

// Catalogue des libellés. La nature appartient au libellé, jamais à la ligne ; le compte suit la nature ;
// un libellé utilisé (locked_at) garde code, nature, compte et pièces (billingItemRules + trigger en base).
const TABLE = 'billing_items';
const COLUMNS = [
  'id',
  'code',
  'label',
  'nature',
  'account_number',
  'allowed_receipt_types',
  'default_price',
  'active',
  'locked_at',
  'created_by',
  'created_at',
  'updated_at',
];
const NATURE_ORDER = "CASE nature WHEN 'prestation' THEN 1 WHEN 'debours' THEN 2 ELSE 3 END";

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// bigint renvoyé en texte par PostgreSQL : converti ici, une seule fois.
function present(row) {
  if (!row) return row;
  return { ...row, default_price: row.default_price == null ? null : toAmount(row.default_price) };
}

function applyFilters(query, { search, nature, active } = {}) {
  if (search) {
    const key = textKey(search);
    query.where((q) => {
      q.whereRaw('code ILIKE ?', [`%${escapeLike(search)}%`]);
      if (key) q.orWhereRaw('label_key LIKE ?', [`%${escapeLike(key)}%`]);
    });
  }
  if (nature) query.where({ nature });
  if (typeof active === 'boolean') query.where({ active });
  return query;
}

/** Liste ; `counts` par nature, sous les autres filtres (cartes de filtrage). */
async function findPaginated(filters = {}) {
  const { page, limit, offset } = pageOf(filters);
  const [{ count }, counts, rows] = await Promise.all([
    applyFilters(db(TABLE), filters).count({ count: '*' }).first(),
    facetCounts(applyFilters(db(TABLE), { ...filters, nature: undefined }), 'nature', NATURES),
    applyFilters(db(TABLE), filters)
      .select(COLUMNS)
      .orderByRaw(`active DESC, ${NATURE_ORDER}, label`)
      .limit(limit)
      .offset(offset),
  ]);
  return { data: rows.map(present), pagination: pagination(page, limit, count), counts };
}

const findById = async (id, trx = db) => present(await trx(TABLE).where({ id }).first(COLUMNS));

const findAccount = (accountNumber, trx) =>
  trx('chart_of_accounts').where({ account_number: accountNumber }).first('account_number', 'name');

function normalize(data) {
  const payload = { ...data };
  if ('label' in data) {
    payload.label = data.label.trim();
    payload.label_key = textKey(payload.label);
    if (!payload.label_key) throw httpError(400, 'Le libellé doit contenir des lettres ou des chiffres.');
  }
  return payload;
}

async function assertAvailable(payload, excludeId, trx) {
  const others = () => {
    const query = trx(TABLE);
    if (excludeId) query.whereNot({ id: excludeId });
    return query;
  };
  if (payload.code && (await others().where({ code: payload.code }).first('id'))) {
    throw httpError(409, `Le code de libellé « ${payload.code} » est déjà utilisé.`);
  }
  if (payload.label_key) {
    const same = await others().where({ label_key: payload.label_key }).first('label');
    if (same) throw httpError(409, `Le libellé « ${same.label} » existe déjà.`);
  }
}

async function create(data, actor, trx = db) {
  const payload = normalize(data);
  assertCoherent(payload, await findAccount(payload.account_number, trx));
  await assertAvailable(payload, null, trx);
  const [row] = await trx(TABLE)
    .insert({ ...payload, created_by: actor.id })
    .returning(COLUMNS);
  return present(row);
}

/** undefined si le libellé n'existe pas. Ordre : saisie (400), existence (404), verrou (409), cohérence, unicité. */
async function update(id, data, trx = db) {
  const payload = normalize(data);
  const current = await trx(TABLE).where({ id }).forUpdate().first(COLUMNS);
  if (!current) return undefined;
  assertUnlockedChange(current, payload);
  if (['nature', 'account_number', 'allowed_receipt_types'].some((field) => field in payload)) {
    const merged = { ...current, ...payload };
    assertCoherent(merged, await findAccount(merged.account_number, trx));
  }
  await assertAvailable(payload, id, trx);
  const [row] = await trx(TABLE).where({ id }).update(payload).returning(COLUMNS);
  return present(row);
}

/**
 * Supprime un libellé jamais utilisé. undefined s'il n'existe pas ; 409 s'il a servi (désactivation à la place).
 */
async function remove(id, trx = db) {
  const current = await trx(TABLE).where({ id }).forUpdate().first('id', 'locked_at');
  if (!current) return undefined;
  if (current.locked_at) throw httpError(409, 'Libellé déjà utilisé : il ne peut plus être supprimé, désactivez-le.');
  return trx(TABLE).where({ id }).del();
}

module.exports = { findPaginated, findById, create, update, remove };
