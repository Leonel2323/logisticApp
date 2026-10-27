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

module.exports = { toAmount, lineAmount, effectiveVatRate, computeVat, computeTotals };
