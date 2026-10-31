const db = require('../config/db');
const { toAmount } = require('../services/billingMath');

// Lectures de la facturation pour le tableau de bord. Accès aux données seulement, en lecture : les seuils et
// les pas sont choisis par dashboardOperationsService. Les montants (bigint renvoyé en texte) sont convertis ici, une fois.
// La situation de paiement est calculée comme partout : factures émises − encaissements non annulés.

const INVOICED_SQL = "COALESCE((SELECT sum(i.gross_total) FROM invoices i WHERE i.file_id = f.id AND i.status = 'emise'), 0)";
const PAID_SQL = `COALESCE((
  SELECT sum(CASE WHEN r.kind = 'remboursement' THEN -r.amount ELSE r.amount END)
    FROM client_receipts r WHERE r.file_id = f.id AND r.reversed_at IS NULL
), 0)`;
const DAY = "to_char(%s, 'YYYY-MM-DD')";
const day = (expression) => DAY.replace('%s', expression);
// Jour civil à Douala d'un instant stocké en UTC.
const DOUALA_DAY = (column) => `(${column} AT TIME ZONE 'Africa/Douala')::date`;

const rowsOf = (result) => result.rows ?? [];

const SERIES_UNITS = ['day', 'week', 'month'];
// Reçu : l'argent entré (provisions et règlements non annulés) ; un remboursement n'est pas un reçu négatif.
const RECEIVED_KINDS = "('provision', 'reglement')";

/**
 * Ce qui est dû maintenant : reste à encaisser (dossiers facturés) et à rembourser (facturés ou annulés),
 * nombre de dossiers facturés, spécimens (mode test) encore émis.
 */
async function balances() {
  const [result, specimens] = await Promise.all([
    db.raw(`
      WITH per_file AS (
        SELECT f.status, ${INVOICED_SQL} AS invoiced, ${PAID_SQL} AS paid
          FROM billing_files f WHERE f.status IN ('facture', 'annule')
      )
      SELECT
        COALESCE(sum(GREATEST(invoiced - paid, 0)) FILTER (WHERE status = 'facture'), 0) AS to_collect,
        COALESCE(sum(GREATEST(paid - invoiced, 0)), 0) AS to_refund,
        count(*) FILTER (WHERE status = 'facture') AS invoiced_files
        FROM per_file
    `),
    db('invoices').where({ status: 'emise', is_specimen: true }).count({ count: '*' }).first(),
  ]);
  const [row] = rowsOf(result);
  return {
    to_collect: toAmount(row.to_collect),
    to_refund: toAmount(row.to_refund),
    invoiced_files: Number(row.invoiced_files),
    specimens: Number(specimens.count),
  };
}

/** Facturé (factures émises) et reçu (provisions et règlements non annulés) datés de la période. */
async function flowTotals({ date_from: from, date_to: to }) {
  const [invoiced, received] = await Promise.all([
    db('invoices').where({ status: 'emise' }).whereBetween('issued_on', [from, to]).sum({ total: 'gross_total' }).first(),
    db('client_receipts').whereNull('reversed_at').whereRaw(`kind IN ${RECEIVED_KINDS}`).whereBetween('received_on', [from, to]).sum({ total: 'amount' }).first(),
  ]);
  return { facture: toAmount(invoiced?.total ?? 0), recu: toAmount(received?.total ?? 0) };
}

/**
 * Facturé et reçu par pas (jour, semaine commençant le lundi, mois) : { bucket: AAAA-MM-JJ, kind, amount }.
 * Les dates des pièces sont des jours civils (déjà à l'heure de Douala).
 */
async function flowSeries({ date_from: from, date_to: to }, unit) {
  if (!SERIES_UNITS.includes(unit)) throw new Error(`Pas de série inconnu : ${unit}`);
  const result = await db.raw(
    `
    SELECT date_trunc('${unit}', issued_on)::date::text AS bucket, 'facture' AS kind, sum(gross_total) AS amount
      FROM invoices WHERE status = 'emise' AND issued_on BETWEEN ?::date AND ?::date GROUP BY 1
    UNION ALL
    SELECT date_trunc('${unit}', received_on)::date::text, 'recu', sum(amount)
      FROM client_receipts WHERE reversed_at IS NULL AND kind IN ${RECEIVED_KINDS} AND received_on BETWEEN ?::date AND ?::date GROUP BY 1
    ORDER BY 1
  `,
    [from, to, from, to]
  );
  return rowsOf(result).map((row) => ({ bucket: row.bucket, kind: row.kind, amount: toAmount(row.amount) }));
}

/** Clients qui doivent le plus (dossiers facturés) : { items: [{ client_id, name, code, balance, files }], count }. */
async function topDebtors(limit) {
  const result = await db.raw(
    `
    WITH per_file AS (
      SELECT f.client_id, ${INVOICED_SQL} - ${PAID_SQL} AS balance FROM billing_files f WHERE f.status = 'facture'
    )
    SELECT c.id AS client_id, c.name, c.code, sum(p.balance) AS balance, count(*)::int AS files, count(*) OVER () AS total
      FROM per_file p JOIN clients c ON c.id = p.client_id
     WHERE p.balance > 0
     GROUP BY c.id, c.name, c.code
     ORDER BY sum(p.balance) DESC, c.name ASC
     LIMIT ?
  `,
    [limit]
  );
  return listOf(rowsOf(result), (row) => ({ ...row, balance: toAmount(row.balance) }));
}

/** { items, count } : `count` est le nombre réel (fenêtre `total`), `items` la liste bornée, sans ce total. */
const listOf = (rows, present) => ({
  items: rows.map(({ total: _total, ...row }) => present(row)),
  count: rows.length > 0 ? Number(rows[0].total) : 0,
});

/**
 * Dossiers facturés qui ont encore un solde à régler et dont la plus ancienne facture émise date d'avant `cutoff`.
 * @param {string} cutoff - jour limite inclus (AAAA-MM-JJ)
 */
async function findUnpaid(cutoff, limit) {
  const result = await db.raw(
    `
    WITH per_file AS (
      SELECT f.id, f.number, c.name AS client_name,
             ${INVOICED_SQL} AS invoiced, ${PAID_SQL} AS paid,
             (SELECT min(i.issued_on) FROM invoices i WHERE i.file_id = f.id AND i.status = 'emise') AS oldest
        FROM billing_files f JOIN clients c ON c.id = f.client_id
       WHERE f.status = 'facture'
    )
    SELECT id AS file_id, number, client_name, invoiced - paid AS balance, ${day('oldest')} AS oldest_invoice_on,
           count(*) OVER () AS total
      FROM per_file
     WHERE invoiced - paid > 0 AND oldest <= ?::date
     ORDER BY oldest ASC, id ASC
     LIMIT ?
  `,
    [cutoff, limit]
  );
  return listOf(rowsOf(result), (row) => ({ ...row, balance: toAmount(row.balance) }));
}

/**
 * Dossiers (ouverts, ou facturés avec un complément à venir) dont des débours ou cautions n'ont toujours pas de
 * pièce justificative, la plus ancienne ligne datant d'avant `cutoff`.
 */
async function findMissingReceipts(cutoff, limit) {
  const result = await db.raw(
    `
    SELECT f.id AS file_id, f.number, c.name AS client_name, count(*)::int AS missing_count,
           ${day(`min(${DOUALA_DAY('l.created_at')})`)} AS since, count(*) OVER () AS total
      FROM billing_file_lines l
      JOIN billing_files f ON f.id = l.file_id
      JOIN clients c ON c.id = f.client_id
     WHERE f.status IN ('ouvert', 'facture') AND l.invoice_id IS NULL AND l.nature <> 'prestation'
       AND NOT (l.actual_amount IS NOT NULL AND l.receipt_ref IS NOT NULL)
     GROUP BY f.id, f.number, c.name
    HAVING min(${DOUALA_DAY('l.created_at')}) <= ?::date
     ORDER BY min(${DOUALA_DAY('l.created_at')}) ASC, f.id ASC
     LIMIT ?
  `,
    [cutoff, limit]
  );
  return listOf(rowsOf(result), (row) => row);
}

/**
 * Cautions payées (montant réel connu) et pas encore récupérées, dont la pièce (ou, à défaut, la saisie) date
 * d'avant `cutoff`. Les dossiers annulés sont exclus.
 */
async function findUnrecoveredCautions(cutoff, limit) {
  const reference = `COALESCE(l.receipt_date, ${DOUALA_DAY('l.created_at')})`;
  const result = await db.raw(
    `
    SELECT l.id AS line_id, f.id AS file_id, f.number, c.name AS client_name, l.label, l.actual_amount AS amount,
           t.name AS third_party_name, ${day(reference)} AS since, count(*) OVER () AS total
      FROM billing_file_lines l
      JOIN billing_files f ON f.id = l.file_id
      JOIN clients c ON c.id = f.client_id
      LEFT JOIN third_parties t ON t.id = l.third_party_id
     WHERE l.nature = 'caution' AND l.actual_amount IS NOT NULL AND l.recovered_at IS NULL
       AND f.status <> 'annule' AND ${reference} <= ?::date
     ORDER BY ${reference} ASC, l.id ASC
     LIMIT ?
  `,
    [cutoff, limit]
  );
  return listOf(rowsOf(result), (row) => ({ ...row, amount: toAmount(row.amount) }));
}

module.exports = { balances, flowTotals, flowSeries, topDebtors, findUnpaid, findMissingReceipts, findUnrecoveredCautions };
