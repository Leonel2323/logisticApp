// Préparation d'une facture à partir d'un dossier, sans accès à la base : sorte de facture, série de numéros,
// lignes à facturer, totaux (billingMath), ce qui empêche l'émission et ce qui demande une confirmation.
// L'aperçu et l'émission passent tous deux par ici : ce que l'utilisateur voit est ce qui est émis.
const { computeTotals, isJustified } = require('./billingMath');

const CLIENT_TYPE_LABELS = Object.freeze({
  intermediaire: 'Intermédiaire',
  imp_exp: 'IMP/EXP',
  hinterland: 'Hinterland',
  particulier: 'Particulier',
});

const hasText = (value) => typeof value === 'string' && value.trim().length > 0;

/**
 * Identité légale exigée du client à l'émission : numéro de CNI pour un particulier, NIU et RCCM sinon.
 * @returns le message à afficher, ou null si l'identité est complète
 */
function clientIdentityProblem(client) {
  const particulier = client.type === 'particulier';
  const complete = particulier ? hasText(client.cni_number) : hasText(client.niu) && hasText(client.rccm);
  if (complete) return null;
  const required = particulier ? 'numéro de CNI' : 'NIU et RCCM';
  const category = CLIENT_TYPE_LABELS[client.type] ?? client.type ?? 'sans catégorie';
  return `Identité légale du client incomplète : ${required} requis pour un client « ${category} » (fiche du client ${client.name}).`;
}

const plural = (count, one, other) => `${count} ${count > 1 ? other : one}`;

/**
 * @param {{ file: { status: string, client: object, lines: object[] }, vat: object, legalIdentity: object,
 *   startDate: string, today: string, provisions?: number }} input - jours au format AAAA-MM-JJ, à Douala ;
 * provisions : reçues du client, déduites de la facture principale seulement (un complément n'en porte pas)
 * @returns {{ kind, is_specimen, series, lines, totals, blockers, warnings }}
 */
function prepareInvoice({ file, vat, legalIdentity, startDate, today, provisions = 0 }) {
  const kind = file.status === 'facture' ? 'complement_debours' : 'principale';
  const isSpecimen = today < startDate;
  // Facture principale : toutes les lignes du dossier ; complément : les débours et cautions pas encore facturés.
  const lines = file.lines.filter((line) => line.invoice_id == null && (kind === 'principale' || line.nature !== 'prestation'));

  const blockers = [];
  if (lines.length === 0) {
    blockers.push({
      code: 'no_lines',
      message: kind === 'principale' ? 'Aucune ligne à facturer.' : 'Aucun débours ni caution à facturer en complément : ajoutez-les au dossier d’abord.',
    });
  }
  const unjustified = lines.filter((line) => !isJustified(line));
  if (unjustified.length > 0) {
    blockers.push({
      code: 'unjustified_lines',
      message: `${plural(unjustified.length, 'ligne', 'lignes')} sans pièce justificative : ${unjustified.map((line) => line.label).join(', ')}. Justifiez-les ou retirez-les du dossier.`,
      lines: unjustified.map((line) => ({ id: line.id, label: line.label })),
    });
  }
  const identity = clientIdentityProblem(file.client);
  if (identity) blockers.push({ code: 'client_identity', message: identity });

  const warnings = [];
  if (legalIdentity?.is_example) {
    warnings.push({
      code: 'example_identity',
      message: 'L’identité légale de FORTRANS (NIU, RCCM, banque) est encore un exemple : elle figurera telle quelle sur la facture.',
    });
  }

  const justified = lines.filter(isJustified);
  return {
    kind,
    is_specimen: isSpecimen,
    series: isSpecimen ? 'SPC' : 'FAC',
    lines,
    totals: computeTotals({ lines: justified.map((line) => ({ nature: line.nature, amount: line.actual_amount })), provisions: kind === 'principale' ? provisions : 0, vat }),
    blockers,
    warnings,
  };
}

module.exports = { prepareInvoice, clientIdentityProblem, CLIENT_TYPE_LABELS };
