const db = require('../config/db');

const TABLE = 'cash_transactions';

// Verrou consultatif propre à la caisse (portée : la transaction) : les écritures sont
// sérialisées, sinon deux écritures simultanées liraient le même solde précédent.
const LEDGER_LOCK_KEY = 731000001;

async function lockLedger(trx) {
  await trx.raw('SELECT pg_advisory_xact_lock(?)', [LEDGER_LOCK_KEY]);
}

/**
 * Ajoute une écriture. Le solde (balance_after) est calculé en SQL à partir de la dernière
 * écriture : aucun montant ne passe par la virgule flottante de JavaScript. À appeler
 * après lockLedger, dans la même transaction.
 * @returns l'écriture, avec `negative` (solde après opération < 0)
 */
async function append(entry, trx) {
  const {
    transaction_type,
    amount,
    transaction_date,
    description = null,
    beneficiary = null,
    reference = null,
    created_by,
    reversal_of = null,
    reversal_reason = null,
  } = entry;

  const { rows } = await trx.raw(
    `INSERT INTO cash_transactions
       (transaction_type, amount, transaction_date, description, beneficiary, reference,
        created_by, reversal_of, reversal_reason, balance_after)
     SELECT ?, ?::numeric, ?::date, ?, ?, ?, ?, ?, ?,
            COALESCE((SELECT balance_after FROM cash_transactions ORDER BY id DESC LIMIT 1), 0)
              + CASE WHEN ? = 'IN' THEN ?::numeric ELSE -(?::numeric) END
     RETURNING *, (balance_after < 0) AS negative`,
    [
      transaction_type,
      amount,
      transaction_date,
      description,
      beneficiary,
      reference,
      created_by,
      reversal_of,
      reversal_reason,
      transaction_type,
      amount,
      amount,
    ]
  );
  return rows[0];
}

function applyFilters(query, { transaction_type, from, to } = {}) {
  if (transaction_type) query.where('transaction_type', transaction_type);
  if (from) query.where('transaction_date', '>=', from);
  if (to) query.where('transaction_date', '<=', to);
  return query;
}

// Ordre de saisie (id) : c'est l'ordre dans lequel balance_after a été calculé.
async function findAll(filters = {}) {
  const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
  const limit = Number(filters.limit) > 0 ? Number(filters.limit) : 50;

  const countQuery = applyFilters(db(TABLE), filters).count({ count: '*' }).first();
  const dataQuery = applyFilters(db(TABLE), filters)
    .select('*')
    .orderBy([{ column: 'id', order: 'desc' }])
    .limit(limit)
    .offset((page - 1) * limit);

  const [{ count }, data] = await Promise.all([countQuery, dataQuery]);
  const total = Number(count);
  return { data, pagination: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) } };
}

async function findById(id) {
  return db(TABLE).where({ id }).first();
}

/** Lit une écriture en verrouillant sa ligne (avant une contre-écriture). */
async function findByIdForUpdate(id, trx) {
  return trx(TABLE).where({ id }).forUpdate().first();
}

async function findReversalOf(id, trx = db) {
  return trx(TABLE).where({ reversal_of: id }).first();
}

/** Solde actuel : celui de la dernière écriture, "0.00" pour une caisse vide. */
async function getBalance() {
  const last = await db(TABLE).select('balance_after').orderBy('id', 'desc').first();
  return last?.balance_after ?? '0.00';
}

// Ni modification ni suppression : ajout seul (triggers en base). Corriger = contre-écriture.
module.exports = { LEDGER_LOCK_KEY, lockLedger, append, findAll, findById, findByIdForUpdate, findReversalOf, getBalance };
