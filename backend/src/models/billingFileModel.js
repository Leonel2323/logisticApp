const db = require('../config/db');
const { pageOf, pagination, escapeLike } = require('../utils/pagination');
const { toAmount } = require('../services/billingMath');

// Dossiers DEB, leurs conteneurs et leurs lignes. Accès aux données seulement : les règles (rattachement,
// statut, nature, pièces) sont dans billingFileService et billingLineRules, et imposées aussi en base.
const TABLE = 'billing_files';
const CONTAINERS = 'billing_file_containers';
const LINES = 'billing_file_lines';

// Ligne justifiée (même règle que billingMath.isJustified) : prestation, ou montant réel + pièce. La
// contrainte billing_file_lines_receipt_check garantit que type et référence vont ensemble.
const JUSTIFIED_SQL = "(l.nature = 'prestation' OR (l.actual_amount IS NOT NULL AND l.receipt_ref IS NOT NULL))";

const FILE_COLUMNS = [
  'f.id',
  'f.number',
  'f.client_id',
  'f.booking_id',
  'f.status',
  'f.legacy_ref',
  'f.customs_regime',
  'f.bl_number',
  'f.vessel',
  'f.shipping_agent',
  'f.goods_description',
  'f.clearance_place',
  'f.taxable_value',
  'f.repertoire_number',
  'f.ct_number',
  'f.cancel_reason',
  'f.cancelled_at',
  'f.cancelled_by',
  'f.created_by',
  'f.created_at',
  'f.updated_at',
];
// Jour sans fuseau : node-pg convertirait une colonne date en objet Date local, décalé une fois en UTC.
const openedOn = (trx) => trx.raw("to_char(f.opened_on, 'YYYY-MM-DD') AS opened_on");

const LINE_COLUMNS = [
  'l.id',
  'l.file_id',
  'l.item_id',
  'l.label',
  'l.nature',
  'l.quantity',
  'l.unit_price',
  'l.estimated_amount',
  'l.actual_amount',
  'l.third_party_id',
  'l.receipt_type',
  'l.receipt_ref',
  'l.paid_from',
  'l.created_by',
  'l.created_at',
  'l.updated_at',
];

const amountOrNull = (value) => (value == null ? null : toAmount(value));

// bigint renvoyé en texte par PostgreSQL : converti ici, une seule fois.
function presentFile(row) {
  if (!row) return row;
  return { ...row, taxable_value: amountOrNull(row.taxable_value) };
}

function presentLine(row) {
  if (!row) return row;
  return {
    ...row,
    unit_price: amountOrNull(row.unit_price),
    estimated_amount: amountOrNull(row.estimated_amount),
    actual_amount: amountOrNull(row.actual_amount),
  };
}

function applyFilters(query, { search, status, client_id: clientId, booking_id: bookingId } = {}) {
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    query.where((q) => {
      q.whereILike('f.number', pattern)
        .orWhereILike('f.legacy_ref', pattern)
        .orWhereILike('f.bl_number', pattern)
        .orWhereILike('c.name', pattern)
        .orWhereILike('b.booking_number', pattern);
    });
  }
  if (status) query.where('f.status', status);
  if (clientId) query.where('f.client_id', clientId);
  if (bookingId) query.where('f.booking_id', bookingId);
  return query;
}

const joined = (trx = db) =>
  trx(`${TABLE} as f`).join('clients as c', 'c.id', 'f.client_id').leftJoin('bookings as b', 'b.id', 'f.booking_id');

/** Liste : dossier, client, booking, nombre de lignes, réel justifié et lignes en attente de justificatif. */
async function findPaginated(filters = {}) {
  const { page, limit, offset } = pageOf(filters);
  const [{ count }, rows] = await Promise.all([
    applyFilters(joined(), filters).count({ count: '*' }).first(),
    applyFilters(joined(), filters)
      .select(
        ...FILE_COLUMNS,
        openedOn(db),
        'c.code as client_code',
        'c.name as client_name',
        'b.booking_number',
        db.raw(`(SELECT count(*) FROM ${LINES} l WHERE l.file_id = f.id)::int AS lines_count`),
        db.raw(`(SELECT COALESCE(sum(l.actual_amount), 0) FROM ${LINES} l WHERE l.file_id = f.id AND ${JUSTIFIED_SQL}) AS actual_total`),
        db.raw(`(SELECT count(*) FROM ${LINES} l WHERE l.file_id = f.id AND NOT ${JUSTIFIED_SQL})::int AS pending_count`)
      )
      .orderBy([
        { column: 'f.opened_on', order: 'desc' },
        { column: 'f.id', order: 'desc' },
      ])
      .limit(limit)
      .offset(offset),
  ]);
  return {
    data: rows.map((row) => ({ ...presentFile(row), actual_total: toAmount(row.actual_total) })),
    pagination: pagination(page, limit, count),
  };
}

const findById = async (id, trx = db) => presentFile(await trx(`${TABLE} as f`).where('f.id', id).first(...FILE_COLUMNS, openedOn(trx)));

/** Lit le dossier en verrouillant sa ligne : les écritures d'un même dossier sont sérialisées. */
async function lockById(id, trx) {
  await trx(TABLE).where({ id }).forUpdate().first('id');
  return findById(id, trx);
}

async function findContainers(fileId, trx = db) {
  return trx(`${CONTAINERS} as fc`)
    .join('containers as ct', 'ct.id', 'fc.container_id')
    .where('fc.file_id', fileId)
    .select('ct.id', 'ct.container_number', 'ct.type', 'ct.status', 'ct.booking_id')
    .orderBy('ct.container_number');
}

async function findLines(fileId, trx = db) {
  const rows = await trx(`${LINES} as l`)
    .join('billing_items as i', 'i.id', 'l.item_id')
    .leftJoin('third_parties as t', 't.id', 'l.third_party_id')
    .where('l.file_id', fileId)
    .select(
      ...LINE_COLUMNS,
      trx.raw("to_char(l.receipt_date, 'YYYY-MM-DD') AS receipt_date"),
      trx.raw("to_char(l.recovered_at, 'YYYY-MM-DD') AS recovered_at"),
      'i.code as item_code',
      'i.account_number',
      'i.allowed_receipt_types',
      't.code as third_party_code',
      't.name as third_party_name'
    )
    .orderByRaw("CASE l.nature WHEN 'prestation' THEN 1 WHEN 'debours' THEN 2 ELSE 3 END, l.id");
  return rows.map(presentLine);
}

/** Fiche : dossier, client, booking (même supprimé, signalé), conteneurs et lignes. null si introuvable. */
async function findDetail(id) {
  const file = await findById(id);
  if (!file) return null;
  const [client, booking, containers, lines] = await Promise.all([
    db('clients').where({ id: file.client_id }).first('id', 'code', 'name', 'type', 'niu', 'rccm'),
    file.booking_id
      ? db('bookings').where({ id: file.booking_id }).first('id', 'booking_number', 'shipping_company', 'deleted_at')
      : null,
    findContainers(id),
    findLines(id),
  ]);
  return { ...file, client, booking: booking ?? null, containers, lines };
}

async function insert(data, trx) {
  const [row] = await trx(TABLE).insert(data).returning('id');
  return findById(row.id, trx);
}

async function update(id, data, trx) {
  await trx(TABLE).where({ id }).update(data);
  return findById(id, trx);
}

// ─── Rattachements ──────────────────────────────────────────────────────────────

const findClient = (id, trx) => trx('clients').where({ id }).first('id', 'name');
const findActiveBooking = (id, trx) => trx('bookings').where({ id }).whereNull('deleted_at').first('id', 'booking_number', 'client_id');

/** Conteneurs demandés, verrouillés : deux dossiers ne peuvent pas prendre le même conteneur en même temps. */
async function lockContainers(ids, trx) {
  if (ids.length === 0) return [];
  return trx('containers').whereIn('id', ids).forUpdate().select('id', 'container_number', 'booking_id');
}

/** Conteneurs déjà pris par un autre dossier non annulé : numéro du conteneur et du dossier. */
async function findTakenContainers(ids, excludeFileId, trx) {
  if (ids.length === 0) return [];
  const query = trx(`${CONTAINERS} as fc`)
    .join(`${TABLE} as f`, 'f.id', 'fc.file_id')
    .join('containers as ct', 'ct.id', 'fc.container_id')
    .whereIn('fc.container_id', ids)
    .whereNot('f.status', 'annule')
    .select('ct.container_number', 'f.number');
  if (excludeFileId) query.whereNot('f.id', excludeFileId);
  return query;
}

async function containerIdsOf(fileId, trx) {
  const rows = await trx(CONTAINERS).where({ file_id: fileId }).select('container_id');
  return rows.map((row) => row.container_id);
}

/** Remplace l'ensemble des conteneurs du dossier (retire les absents, ajoute les nouveaux). */
async function replaceContainers(fileId, ids, trx) {
  const current = await containerIdsOf(fileId, trx);
  const removed = current.filter((id) => !ids.includes(id));
  const added = ids.filter((id) => !current.includes(id));
  if (removed.length > 0) await trx(CONTAINERS).where({ file_id: fileId }).whereIn('container_id', removed).del();
  if (added.length > 0) await trx(CONTAINERS).insert(added.map((containerId) => ({ file_id: fileId, container_id: containerId })));
  return { added, removed };
}

// ─── Lignes ─────────────────────────────────────────────────────────────────────

async function findLine(fileId, lineId, trx = db) {
  const row = await trx(`${LINES} as l`)
    .where({ 'l.id': lineId, 'l.file_id': fileId })
    .first(
      ...LINE_COLUMNS,
      trx.raw("to_char(l.receipt_date, 'YYYY-MM-DD') AS receipt_date"),
      trx.raw("to_char(l.recovered_at, 'YYYY-MM-DD') AS recovered_at")
    );
  return presentLine(row);
}

async function insertLine(data, trx) {
  const [row] = await trx(LINES).insert(data).returning('id');
  return findLine(data.file_id, row.id, trx);
}

async function updateLine(fileId, lineId, data, trx) {
  await trx(LINES).where({ id: lineId, file_id: fileId }).update(data);
  return findLine(fileId, lineId, trx);
}

const deleteLine = (fileId, lineId, trx) => trx(LINES).where({ id: lineId, file_id: fileId }).del();

module.exports = {
  findPaginated,
  findById,
  lockById,
  findDetail,
  findContainers,
  findLines,
  insert,
  update,
  findClient,
  findActiveBooking,
  lockContainers,
  findTakenContainers,
  containerIdsOf,
  replaceContainers,
  findLine,
  insertLine,
  updateLine,
  deleteLine,
};
