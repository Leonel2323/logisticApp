const db = require('../config/db');
const { toAmount } = require('../services/billingMath');

// Encaissements des clients. Accès aux données seulement : les règles (sens, plafond d'un remboursement,
// annulation) sont dans receiptService, et imposées aussi en base (trigger client_receipts_guard).
const TABLE = 'client_receipts';

const COLUMNS = [
  'r.id',
  'r.file_id',
  'r.client_id',
  'r.kind',
  'r.amount',
  'r.method',
  'r.reference',
  'r.note',
  'r.created_at',
  'r.created_by',
  'r.reverse_reason',
  'r.reversed_at',
  'r.reversed_by',
];
// Jour sans fuseau : node-pg convertirait une colonne date en objet Date local, décalé une fois en UTC.
const receivedOn = (trx) => trx.raw("to_char(r.received_on, 'YYYY-MM-DD') AS received_on");

// bigint renvoyé en texte par PostgreSQL : converti ici, une seule fois.
const present = (row) => (row ? { ...row, amount: toAmount(row.amount) } : row);

const base = (trx) => trx(`${TABLE} as r`);

const findById = async (id, trx = db) => present(await base(trx).where('r.id', id).first(...COLUMNS, receivedOn(trx)));

/** Verrouille la ligne de l'encaissement (annulation sérialisée), puis la relit. */
async function lockById(id, trx) {
  await trx(TABLE).where({ id }).forUpdate().first('id');
  return findById(id, trx);
}

/** Encaissements d'un dossier, du plus récent au plus ancien, annulés compris (visibles, barrés). */
async function findByFile(fileId, trx = db) {
  const rows = await base(trx)
    .leftJoin('users as cu', 'cu.id', 'r.created_by')
    .leftJoin('users as ru', 'ru.id', 'r.reversed_by')
    .where('r.file_id', fileId)
    .select(...COLUMNS, receivedOn(trx), 'cu.full_name as created_by_name', 'ru.full_name as reversed_by_name')
    .orderBy([
      { column: 'r.received_on', order: 'desc' },
      { column: 'r.id', order: 'desc' },
    ]);
  return rows.map(present);
}

/**
 * Ce qui entre dans la situation de paiement d'un dossier : factures émises (spécimens compris tant qu'ils ne
 * sont pas annulés) et encaissements non annulés, par sorte. Montants convertis ici, une seule fois.
 */
async function totalsForFile(fileId, trx = db) {
  const [invoiced, rows] = await Promise.all([
    trx('invoices').where({ file_id: fileId, status: 'emise' }).sum({ total: 'gross_total' }).first(),
    trx(TABLE).where({ file_id: fileId }).whereNull('reversed_at').select('kind').sum({ total: 'amount' }).groupBy('kind'),
  ]);
  const byKind = Object.fromEntries(rows.map((row) => [row.kind, toAmount(row.total)]));
  return {
    invoiced: toAmount(invoiced?.total ?? 0),
    provisions: byKind.provision ?? 0,
    settlements: byKind.reglement ?? 0,
    refunds: byKind.remboursement ?? 0,
  };
}

async function insert(data, trx) {
  const [row] = await trx(TABLE).insert(data).returning('id');
  return findById(row.id, trx);
}

async function markReversed(id, data, trx) {
  await trx(TABLE).where({ id }).update(data);
  return findById(id, trx);
}

module.exports = { findById, lockById, findByFile, totalsForFile, insert, markReversed };
