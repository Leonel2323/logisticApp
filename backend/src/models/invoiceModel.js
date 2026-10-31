const db = require('../config/db');
const { pageOf, pagination, escapeLike } = require('../utils/pagination');
const { toAmount } = require('../services/billingMath');
const { facetCounts } = require('../utils/facetCounts');
const { INVOICE_STATUSES } = require('../constants/billing');

// Factures FAC / spécimens SPC et leurs lignes figées. Accès aux données seulement : les règles (émission,
// annulation, lignes justifiées) sont dans invoiceService et invoiceRules, et imposées aussi en base.
const TABLE = 'invoices';
const LINES = 'invoice_lines';

const COLUMNS = [
  'i.id',
  'i.number',
  'i.file_id',
  'i.client_id',
  'i.kind',
  'i.status',
  'i.is_specimen',
  'i.issued_at',
  'i.issued_by',
  'i.vat_base_rate_bp',
  'i.vat_additional_pct',
  'i.prestations_ht',
  'i.vat_amount',
  'i.prestations_ttc',
  'i.debours',
  'i.cautions',
  'i.gross_total',
  'i.provisions',
  'i.net_to_pay',
  'i.snapshot',
  'i.cancel_reason',
  'i.cancelled_at',
  'i.cancelled_by',
];
const AMOUNTS = ['prestations_ht', 'vat_amount', 'prestations_ttc', 'debours', 'cautions', 'gross_total', 'provisions'];

// Jour sans fuseau : node-pg convertirait une colonne date en objet Date local, décalé une fois en UTC.
const issuedOn = (trx) => trx.raw("to_char(i.issued_on, 'YYYY-MM-DD') AS issued_on");

// bigint renvoyé en texte par PostgreSQL : converti ici, une seule fois. Le net peut être négatif (à rembourser).
function present(row) {
  if (!row) return row;
  const result = { ...row };
  AMOUNTS.forEach((column) => {
    if (column in row) result[column] = toAmount(row[column]);
  });
  if ('net_to_pay' in row) result.net_to_pay = toAmount(row.net_to_pay, { allowNegative: true });
  return result;
}

function presentLine(row) {
  return { ...row, unit_price: row.unit_price == null ? null : toAmount(row.unit_price), amount: toAmount(row.amount) };
}

const SPECIMEN = { true: true, false: false };

function applyFilters(query, { search, status, kind, specimen, client_id: clientId, file_id: fileId } = {}) {
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    query.where((q) => {
      q.whereILike('i.number', pattern).orWhereILike('f.number', pattern).orWhereILike('f.legacy_ref', pattern).orWhereILike('c.name', pattern);
    });
  }
  if (status) query.where('i.status', status);
  if (kind) query.where('i.kind', kind);
  if (specimen !== undefined && specimen in SPECIMEN) query.where('i.is_specimen', SPECIMEN[specimen]);
  if (clientId) query.where('i.client_id', clientId);
  if (fileId) query.where('i.file_id', fileId);
  return query;
}

const joined = (trx = db) => trx(`${TABLE} as i`).join('clients as c', 'c.id', 'i.client_id').join('billing_files as f', 'f.id', 'i.file_id');

/** Liste : facture, client, dossier et montants, les plus récentes d'abord ; `counts` par statut, sous les autres filtres. */
async function findPaginated(filters = {}) {
  const { page, limit, offset } = pageOf(filters);
  const [{ count }, counts, rows] = await Promise.all([
    applyFilters(joined(), filters).count({ count: '*' }).first(),
    facetCounts(applyFilters(joined(), { ...filters, status: undefined }), 'i.status', INVOICE_STATUSES),
    applyFilters(joined(), filters)
      .select(
        'i.id',
        'i.number',
        'i.kind',
        'i.status',
        'i.is_specimen',
        'i.issued_at',
        issuedOn(db),
        'i.gross_total',
        'i.net_to_pay',
        'i.file_id',
        'f.number as file_number',
        'c.id as client_id',
        'c.code as client_code',
        'c.name as client_name'
      )
      .orderBy([
        { column: 'i.issued_at', order: 'desc' },
        { column: 'i.id', order: 'desc' },
      ])
      .limit(limit)
      .offset(offset),
  ]);
  return { data: rows.map(present), pagination: pagination(page, limit, count), counts };
}

const findById = async (id, trx = db) => present(await trx(`${TABLE} as i`).where('i.id', id).first(...COLUMNS, issuedOn(trx)));

/** Avec le code de vérification : pour le PDF seulement (le QR le porte). */
const findByIdWithCode = async (id, trx = db) =>
  present(await trx(`${TABLE} as i`).where('i.id', id).first(...COLUMNS, 'i.verification_code', issuedOn(trx)));

const findByNumber = async (number) =>
  present(await db(`${TABLE} as i`).where('i.number', number).first(...COLUMNS, 'i.verification_code', issuedOn(db)));

/** Lit la facture en verrouillant sa ligne : deux annulations simultanées sont sérialisées. */
async function lockById(id, trx) {
  await trx(TABLE).where({ id }).forUpdate().first('id');
  return findById(id, trx);
}

async function findLines(invoiceId, trx = db) {
  const rows = await trx(LINES)
    .where({ invoice_id: invoiceId })
    .select(
      'id',
      'file_line_id',
      'position',
      'label',
      'nature',
      'account_number',
      'quantity',
      'unit_price',
      'amount',
      'third_party_name',
      'receipt_type',
      'receipt_ref',
      trx.raw("to_char(receipt_date, 'YYYY-MM-DD') AS receipt_date")
    )
    .orderBy('position');
  return rows.map(presentLine);
}

/** Fiche : facture, lignes figées, dossier (et son booking), émetteur et auteur de l'annulation. null si introuvable. */
async function findDetail(id) {
  const invoice = await findById(id);
  if (!invoice) return null;
  const [lines, fileRow, users] = await Promise.all([
    findLines(id),
    db('billing_files as f')
      .leftJoin('bookings as b', 'b.id', 'f.booking_id')
      .where('f.id', invoice.file_id)
      .first('f.id', 'f.number', 'f.status', 'b.id as booking_id', 'b.booking_number'),
    db('users').whereIn('id', [invoice.issued_by, invoice.cancelled_by].filter(Boolean)).select('id', 'full_name'),
  ]);
  const { booking_id: bookingId, booking_number: bookingNumber, ...file } = fileRow;
  const booking = bookingId ? { id: bookingId, booking_number: bookingNumber } : null;
  const nameOf = (userId) => users.find((user) => user.id === userId)?.full_name ?? null;
  return { ...invoice, lines, file: { ...file, booking }, issued_by_name: nameOf(invoice.issued_by), cancelled_by_name: nameOf(invoice.cancelled_by) };
}

/** Factures d'un dossier, de la plus ancienne à la plus récente. */
async function findByFile(fileId, trx = db) {
  const rows = await trx(`${TABLE} as i`)
    .where('i.file_id', fileId)
    .select('i.id', 'i.number', 'i.kind', 'i.status', 'i.is_specimen', 'i.issued_at', issuedOn(trx), 'i.gross_total', 'i.net_to_pay')
    .orderBy([
      { column: 'i.issued_at', order: 'asc' },
      { column: 'i.id', order: 'asc' },
    ]);
  return rows.map(present);
}

/** Factures complémentaires encore émises d'un dossier (elles s'annulent avant la principale). */
const findActiveComplements = (fileId, trx) =>
  trx(TABLE).where({ file_id: fileId, kind: 'complement_debours', status: 'emise' }).select('id', 'number').orderBy('id');

const findUserName = async (userId, trx) => (await trx('users').where({ id: userId }).first('full_name'))?.full_name ?? null;

async function insert(data, trx) {
  const [row] = await trx(TABLE)
    .insert({ ...data, snapshot: JSON.stringify(data.snapshot) })
    .returning('id');
  return findById(row.id, trx);
}

const insertLines = (rows, trx) => trx(LINES).insert(rows);

/** Rattache les lignes du dossier à leur facture : elles ne changent plus et ne se facturent plus. */
const attachLines = (invoiceId, fileId, lineIds, trx) =>
  trx('billing_file_lines').where({ file_id: fileId }).whereIn('id', lineIds).whereNull('invoice_id').update({ invoice_id: invoiceId });

/** Libère les lignes d'une facture annulée : elles redeviennent modifiables et facturables. */
const releaseLines = (invoiceId, trx) => trx('billing_file_lines').where({ invoice_id: invoiceId }).update({ invoice_id: null });

async function update(id, data, trx) {
  await trx(TABLE).where({ id }).update(data);
  return findById(id, trx);
}

module.exports = {
  findPaginated,
  findById,
  findByIdWithCode,
  findByNumber,
  lockById,
  findLines,
  findDetail,
  findByFile,
  findActiveComplements,
  findUserName,
  insert,
  insertLines,
  attachLines,
  releaseLines,
  update,
};
