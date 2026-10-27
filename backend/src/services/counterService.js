// Numéros annuels sans trou : DEB (dossier, à l'ouverture) et FAC (facture, à l'émission). Le compteur est
// incrémenté dans la transaction qui consomme le numéro : si elle échoue, le numéro n'est pas consommé.
// Le verrou de ligne pris par l'UPSERT sérialise deux émissions simultanées.
const { DOCUMENT_KINDS } = require('../constants/billing');
const { isCalendarDay } = require('../validations/dates');

const DIGITS = 5;

/** FAC, 2027, 1 → "FAC2700001". */
function formatDocumentNumber(kind, year, value) {
  return `${kind}${String(year % 100).padStart(2, '0')}${String(value).padStart(DIGITS, '0')}`;
}

/**
 * Prochain numéro du type pour l'année de `day` (jour à Douala, AAAA-MM-JJ).
 * @param {import('knex').Knex.Transaction} trx - obligatoire
 */
async function next(trx, kind, day) {
  if (!trx) throw new Error('Un numéro se consomme dans une transaction.');
  if (!DOCUMENT_KINDS.includes(kind)) throw new Error('Type de numéro inconnu.');
  if (typeof day !== 'string' || !isCalendarDay(day)) throw new Error('Date de numérotation invalide.');
  const year = Number(day.slice(0, 4));
  const result = await trx.raw(
    `INSERT INTO document_counters (kind, year, last_value) VALUES (?, ?, 1)
     ON CONFLICT (kind, year) DO UPDATE SET last_value = document_counters.last_value + 1
     RETURNING last_value`,
    [kind, year]
  );
  return formatDocumentNumber(kind, year, Number(result.rows[0].last_value));
}

module.exports = { next, formatDocumentNumber };
