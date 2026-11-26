// Totaux d'un dossier DEB : prévu, réel justifié, écart, lignes en attente de justificatif.
const { isJustified, summarizeFile } = require('../billingMath');

const VAT = { base_rate_bp: 1750, additional_pct: 10 }; // 19,25 %

const service = (actual, estimated = null) => ({ nature: 'prestation', actual_amount: actual, estimated_amount: estimated });
const outlay = (actual, extra = {}) => ({
  nature: 'debours',
  actual_amount: actual,
  estimated_amount: null,
  receipt_type: 'recu_douane',
  receipt_ref: 'Q-1',
  ...extra,
});

// État DEB2500558 (client KREW), tel que relevé sur l'image de l'Excel : 19 lignes. « Frais de dossier » est
// porté en prestation, « Divers + tel » et « Autres interventions » sont intégrés aux honoraires (prestation).
const DEB2500558 = [
  ['Maintenance', 'debours', 8000],
  ['Relevage', 'debours', 26500],
  ['Frais de dossier', 'prestation', 73000],
  ['Caution', 'caution', 20000],
  ['Redevance PAK', 'debours', 94000],
  ['Acconage', 'debours', 218000],
  ['Transport livraison', 'prestation', 370000],
  ['Scanner Kribi', 'debours', 102000],
  ['Vacation inspecteur', 'debours', 1000000],
  ['Liquidation', 'prestation', 50000],
  ['Halcomi mobile douane', 'debours', 300000],
  ['Brigade douane', 'debours', 200000],
  ['Constatation', 'debours', 80000],
  ['Frais de route', 'prestation', 50000],
  ['Divers + tel', 'prestation', 25000],
  ['Autres interventions', 'prestation', 100000],
  ['Vacation DGD9', 'debours', 200000],
  ['Frais de banque', 'debours', 20000],
  ['Droits de douane', 'debours', 9880593],
].map(([label, nature, amount]) =>
  nature === 'prestation'
    ? { label, ...service(String(amount)) }
    : { label, nature, actual_amount: String(amount), estimated_amount: null, receipt_type: 'recu_douane', receipt_ref: `P-${label}` }
);

describe('isJustified', () => {
  it('always counts a service: FORTRANS bills it itself', () => {
    expect(isJustified(service(50000))).toBe(true);
  });

  it('counts a disbursement or a deposit only with its real amount, receipt type and reference', () => {
    expect(isJustified(outlay(1000))).toBe(true);
    expect(isJustified(outlay(null, { receipt_type: null, receipt_ref: null }))).toBe(false);
    expect(isJustified(outlay(1000, { receipt_type: null, receipt_ref: null }))).toBe(false);
    expect(isJustified(outlay(1000, { receipt_ref: '  ' }))).toBe(false);
    expect(isJustified({ ...outlay(20000), nature: 'caution' })).toBe(true);
  });
});

describe('summarizeFile', () => {
  it('finds the 19 lines of DEB2500558 and their real total of 12 817 093 FCFA', () => {
    const summary = summarizeFile({ lines: DEB2500558, vat: VAT });
    expect(summary.lines_count).toBe(19);
    expect(summary.actual.total).toBe(12817093);
    expect(summary.actual).toEqual({ prestation: 668000, debours: 12129093, caution: 20000, total: 12817093 });
    expect(summary.pending).toEqual({ count: 0, estimated: 0 });
  });

  it('applies the VAT once on the services of DEB2500558 (estimate, no provision before lot 4)', () => {
    const { totals } = summarizeFile({ lines: DEB2500558, vat: VAT });
    expect(totals).toEqual({
      prestations_ht: 668000,
      vat_amount: 128590,
      prestations_ttc: 796590,
      debours: 12129093,
      cautions: 20000,
      gross_total: 12945683,
      provisions: 0,
      net_to_pay: 12945683,
    });
  });

  it('keeps unjustified lines out of the real total, and lists them with their estimate', () => {
    const lines = [
      service(100000, 90000),
      outlay(5000, { estimated_amount: 6000 }),
      outlay(7000, { estimated_amount: 7000, receipt_type: null, receipt_ref: null }),
      { nature: 'caution', actual_amount: null, estimated_amount: 20000, receipt_type: null, receipt_ref: null },
    ];
    const summary = summarizeFile({ lines, vat: VAT });
    expect(summary.estimated).toEqual({ prestation: 90000, debours: 13000, caution: 20000, total: 123000 });
    expect(summary.actual).toEqual({ prestation: 100000, debours: 5000, caution: 0, total: 105000 });
    expect(summary.pending).toEqual({ count: 2, estimated: 27000 });
    expect(summary.totals.debours).toBe(5000);
    expect(summary.totals.cautions).toBe(0);
  });

  it('measures the variance on the lines that have both an estimate and a justified amount', () => {
    const lines = [service(100000, 90000), outlay(5000, { estimated_amount: 6000 }), service(30000)];
    expect(summarizeFile({ lines, vat: VAT }).variance).toBe(9000);
  });

  it('returns zeros for an empty file', () => {
    const summary = summarizeFile({ lines: [], vat: VAT });
    expect(summary.lines_count).toBe(0);
    expect(summary.actual.total).toBe(0);
    expect(summary.estimated.total).toBe(0);
    expect(summary.variance).toBe(0);
    expect(summary.totals.net_to_pay).toBe(0);
  });

  it('refuses an unknown nature rather than ignoring it', () => {
    expect(() => summarizeFile({ lines: [{ nature: 'autre', actual_amount: 1 }], vat: VAT })).toThrow('Nature de ligne inconnue.');
  });
});
