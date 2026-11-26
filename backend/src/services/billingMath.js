// Calculs de la facturation, sans dépendance : seule source des montants (le serveur reste juge, le
// navigateur n'affiche qu'une estimation). Montants en francs CFA entiers ; la TVA est calculée une seule
// fois sur le total HT, en entiers (BigInt) pour ne jamais dériver, et arrondie au franc le plus proche
// (moitié vers le haut).
//
//   Prestations TTC + Débours (cautions comprises) − Provisions = Net à payer (négatif : à rembourser).

const { NATURES } = require('../constants/billing');

function invalidAmount() {
  return Object.assign(new Error('Montant invalide : un nombre entier de francs CFA est attendu.'), { status: 400 });
}

/**
 * Montant en francs entiers. PostgreSQL renvoie les bigint en texte : c'est ici, et seulement ici, qu'ils
 * deviennent des nombres, après vérification qu'ils sont entiers et sûrs (Number.isSafeInteger).
 */
function toAmount(value, { allowNegative = false } = {}) {
  let number;
  if (typeof value === 'number') number = value;
  else if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) number = Number(value.trim());
  else throw invalidAmount();
  if (!Number.isSafeInteger(number) || (!allowNegative && number < 0)) throw invalidAmount();
  return number;
}

function lineAmount(quantity, unitPrice) {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw Object.assign(new Error('Quantité invalide : un nombre entier positif est attendu.'), { status: 400 });
  }
  return toAmount(quantity * toAmount(unitPrice));
}

/** Taux effectif en % (affichage) : taux de base × (1 + centimes additionnels). 1750 bp et 10 % → 19,25. */
function effectiveVatRate({ base_rate_bp: baseRateBp, additional_pct: additionalPct }) {
  return (baseRateBp * (100 + additionalPct)) / 100 / 100;
}

/** TVA d'un total HT : HT × base_bp × (100 + centimes) / 1 000 000, arrondie au franc (moitié vers le haut). */
function computeVat(ht, { base_rate_bp: baseRateBp, additional_pct: additionalPct }) {
  const numerator = BigInt(toAmount(ht)) * BigInt(baseRateBp) * BigInt(100 + additionalPct);
  const denominator = 1_000_000n;
  return toAmount(Number((numerator * 2n + denominator) / (denominator * 2n)));
}

/**
 * Totaux d'un document à partir de ses lignes justifiées. Aucun total n'est saisi : tout vient d'ici.
 * @param {{ lines: { nature: string, amount: number|string }[], provisions: number|string, vat: object }} input
 */
function computeTotals({ lines, provisions, vat }) {
  const sums = { prestation: 0, debours: 0, caution: 0 };
  lines.forEach((line) => {
    if (!NATURES.includes(line.nature)) {
      throw Object.assign(new Error('Nature de ligne inconnue.'), { status: 400 });
    }
    sums[line.nature] = toAmount(sums[line.nature] + toAmount(line.amount));
  });
  const vatAmount = computeVat(sums.prestation, vat);
  const prestationsTtc = toAmount(sums.prestation + vatAmount);
  const grossTotal = toAmount(prestationsTtc + sums.debours + sums.caution);
  const provisionsAmount = toAmount(provisions);
  return {
    prestations_ht: sums.prestation,
    vat_amount: vatAmount,
    prestations_ttc: prestationsTtc,
    debours: sums.debours,
    cautions: sums.caution,
    gross_total: grossTotal,
    provisions: provisionsAmount,
    net_to_pay: grossTotal - provisionsAmount,
  };
}

const hasText = (value) => typeof value === 'string' && value.trim().length > 0;

/**
 * Ligne justifiée, donc comptée dans le réel : une prestation toujours (FORTRANS la facture elle-même) ; un
 * débours ou une caution seulement avec son montant réel, le type et la référence de sa pièce.
 */
function isJustified(line) {
  if (line.nature === 'prestation') return line.actual_amount != null;
  return line.actual_amount != null && hasText(line.receipt_type) && hasText(line.receipt_ref);
}

const emptyByNature = () => ({ prestation: 0, debours: 0, caution: 0, total: 0 });

function addTo(sums, nature, amount) {
  sums[nature] = toAmount(sums[nature] + amount);
  sums.total = toAmount(sums.total + amount);
}

/**
 * Situation d'un dossier, calculée à partir de ses lignes : prévu, réel justifié, écart (réel − prévu sur les
 * lignes qui ont les deux), lignes en attente de justificatif, et estimation de la facture (TVA en vigueur,
 * sans provision avant le lot 4).
 * @param {{ lines: object[], vat: object }} input
 */
function summarizeFile({ lines, vat }) {
  const estimated = emptyByNature();
  const actual = emptyByNature();
  const pending = { count: 0, estimated: 0 };
  let variance = 0;
  const justified = [];

  lines.forEach((line) => {
    if (!NATURES.includes(line.nature)) {
      throw Object.assign(new Error('Nature de ligne inconnue.'), { status: 400 });
    }
    const estimate = line.estimated_amount == null ? null : toAmount(line.estimated_amount);
    if (estimate !== null) addTo(estimated, line.nature, estimate);
    if (!isJustified(line)) {
      pending.count += 1;
      pending.estimated = toAmount(pending.estimated + (estimate ?? 0));
      return;
    }
    const amount = toAmount(line.actual_amount);
    addTo(actual, line.nature, amount);
    justified.push({ nature: line.nature, amount });
    if (estimate !== null) variance += amount - estimate;
  });

  return {
    lines_count: lines.length,
    estimated,
    actual,
    variance,
    pending,
    totals: computeTotals({ lines: justified, provisions: 0, vat }),
  };
}

/**
 * Situation de paiement d'un dossier, calculée (jamais stockée) : facturé (factures émises) − encaissé net
 * (provisions + règlements − remboursements, encaissements annulés exclus).
 *   solde > 0 : à régler (rien reçu) ou partiellement réglé ; = 0 : soldé ; < 0 : à rembourser au client.
 * Un dossier ouvert n'a pas encore de situation (ses provisions se voient seulement) ; un dossier annulé n'en
 * a une que s'il reste de l'argent à rendre.
 * @param {{ fileStatus: string, invoiced: number|string, provisions: number|string, settlements: number|string, refunds: number|string }} input
 */
function paymentSituation({ fileStatus, invoiced, provisions, settlements, refunds }) {
  const invoicedAmount = toAmount(invoiced);
  const paid = toAmount(toAmount(provisions) + toAmount(settlements) - toAmount(refunds), { allowNegative: true });
  const balance = toAmount(invoicedAmount - paid, { allowNegative: true });
  let status = null;
  if (fileStatus === 'facture' || fileStatus === 'annule') {
    if (balance < 0) status = 'a_rembourser';
    else if (fileStatus === 'annule' || (invoicedAmount === 0 && paid === 0)) status = null;
    else if (balance === 0) status = 'solde';
    else status = paid > 0 ? 'partiel' : 'a_regler';
  }
  return { status, invoiced: invoicedAmount, paid, balance, to_refund: Math.max(0, -balance) };
}

module.exports = { toAmount, lineAmount, effectiveVatRate, computeVat, computeTotals, isJustified, summarizeFile, paymentSituation };
