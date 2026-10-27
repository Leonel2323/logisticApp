const {
  toAmount,
  lineAmount,
  effectiveVatRate,
  computeVat,
  computeTotals,
} = require('../billingMath');

const VAT = { base_rate_bp: 1750, additional_pct: 10 }; // 19,25 %

// Générateur pseudo-aléatoire reproductible (mulberry32) : les tests de propriété restent stables.
function rng(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('toAmount', () => {
  it('accepts integers and the text form PostgreSQL returns for bigint', () => {
    expect(toAmount(0)).toBe(0);
    expect(toAmount('12817093')).toBe(12817093);
    expect(toAmount(9880593)).toBe(9880593);
  });

  it('refuses anything that is not a whole, safe number of francs', () => {
    ['12.5', 12.5, '', null, undefined, 'abc', '9007199254740993', Number.NaN, Infinity].forEach((value) => {
      expect(() => toAmount(value)).toThrow('Montant invalide');
    });
  });

  it('refuses negative amounts unless allowed', () => {
    expect(() => toAmount(-1)).toThrow('Montant invalide');
    expect(toAmount('-500', { allowNegative: true })).toBe(-500);
  });
});

describe('lineAmount', () => {
  it('multiplies a whole quantity by a unit price', () => {
    expect(lineAmount(3, 26500)).toBe(79500);
    expect(lineAmount(1, '370000')).toBe(370000);
  });

  it('refuses a quantity that is not a positive whole number', () => {
    [0, -1, 1.5, '2', null].forEach((quantity) => {
      expect(() => lineAmount(quantity, 1000)).toThrow('Quantité invalide');
    });
  });

  it('refuses a product beyond the safe range rather than rounding it', () => {
    expect(() => lineAmount(1000, Number.MAX_SAFE_INTEGER)).toThrow('Montant invalide');
  });
});

describe('effectiveVatRate', () => {
  it('combines the base rate and the communal additional cents: 17.5 % + 10 % = 19.25 %', () => {
    expect(effectiveVatRate(VAT)).toBe(19.25);
  });

  it('works for other rates set in the settings', () => {
    expect(effectiveVatRate({ base_rate_bp: 1800, additional_pct: 0 })).toBe(18);
    expect(effectiveVatRate({ base_rate_bp: 0, additional_pct: 10 })).toBe(0);
  });
});

describe('computeVat', () => {
  it('applies 19.25 % once to the total excluding tax, rounded to the nearest franc', () => {
    expect(computeVat(470000, VAT)).toBe(90475);
    expect(computeVat(100, VAT)).toBe(19); // 19,25 → 19
    expect(computeVat(2, VAT)).toBe(0); // 0,385 → 0
    expect(computeVat(6, VAT)).toBe(1); // 1,155 → 1
  });

  it('rounds exact halves up', () => {
    // 1750 bp sans centimes : 2 × 17,5 % = 0,35 ; 10 × 17,5 % = 1,75 → 2 ; 2 × 25 % = 0,5 → 1
    expect(computeVat(10, { base_rate_bp: 1750, additional_pct: 0 })).toBe(2);
    expect(computeVat(2, { base_rate_bp: 2500, additional_pct: 0 })).toBe(1);
  });

  it('is never off by more than half a franc from the exact value (property)', () => {
    const random = rng(42);
    for (let i = 0; i < 2000; i += 1) {
      const ht = Math.floor(random() * 50_000_000_000);
      const vat = computeVat(ht, VAT);
      const exact = (ht * 1925) / 10000;
      expect(Math.abs(vat - exact)).toBeLessThanOrEqual(0.5);
      expect(Number.isSafeInteger(vat)).toBe(true);
    }
  });

  it('stays exact on amounts where floating point would drift', () => {
    expect(computeVat(4_000_000_000_000, VAT)).toBe(770_000_000_000);
  });
});

describe('computeTotals', () => {
  // État DEB2500558 (client KREW) : natures proposées par la conception ; « Frais de dossier » dédoublé
  // côté SOBRO (prestation), les deux lignes supprimées (« Divers + tel », « Autres interventions ») gardées
  // ici en prestation pour retrouver la somme des 19 lignes.
  const DEB2500558 = [
    { nature: 'debours', amount: 8000 },
    { nature: 'debours', amount: 26500 },
    { nature: 'prestation', amount: 73000 },
    { nature: 'caution', amount: 20000 },
    { nature: 'debours', amount: 94000 },
    { nature: 'debours', amount: 218000 },
    { nature: 'prestation', amount: 370000 },
    { nature: 'debours', amount: 102000 },
    { nature: 'debours', amount: 1000000 },
    { nature: 'prestation', amount: 50000 },
    { nature: 'debours', amount: 300000 },
    { nature: 'debours', amount: 200000 },
    { nature: 'debours', amount: 80000 },
    { nature: 'prestation', amount: 50000 },
    { nature: 'prestation', amount: 25000 },
    { nature: 'prestation', amount: 100000 },
    { nature: 'debours', amount: 200000 },
    { nature: 'debours', amount: 20000 },
    { nature: 'debours', amount: 9880593 },
  ];

  it('finds 12 817 093 as the sum of the 19 lines of DEB2500558 (never the printed 12 827 093)', () => {
    const totals = computeTotals({ lines: DEB2500558, provisions: 0, vat: VAT });
    expect(totals.prestations_ht + totals.debours + totals.cautions).toBe(12817093);
  });

  it('splits the lines by nature and applies VAT to services only', () => {
    const totals = computeTotals({ lines: DEB2500558, provisions: 5_000_000, vat: VAT });
    expect(totals).toEqual({
      prestations_ht: 668000,
      vat_amount: 128590,
      prestations_ttc: 796590,
      debours: 12129093,
      cautions: 20000,
      gross_total: 12945683,
      provisions: 5_000_000,
      net_to_pay: 7945683,
    });
  });

  it('gives a negative net when provisions exceed the total: to refund the client', () => {
    const totals = computeTotals({ lines: [{ nature: 'debours', amount: 90000 }], provisions: 100000, vat: VAT });
    expect(totals.net_to_pay).toBe(-10000);
  });

  it('accepts amounts as text (bigint from PostgreSQL)', () => {
    const totals = computeTotals({ lines: [{ nature: 'prestation', amount: '1000' }], provisions: '0', vat: VAT });
    expect(totals.prestations_ttc).toBe(1193);
  });

  it('refuses an unknown nature', () => {
    expect(() => computeTotals({ lines: [{ nature: 'autre', amount: 1 }], provisions: 0, vat: VAT })).toThrow(
      'Nature de ligne inconnue'
    );
  });

  it('always balances: TTC = HT + VAT and net = TTC + débours + cautions − provisions (property)', () => {
    const random = rng(7);
    const natures = ['prestation', 'debours', 'caution'];
    for (let i = 0; i < 500; i += 1) {
      const lines = Array.from({ length: 1 + Math.floor(random() * 25) }, () => ({
        nature: natures[Math.floor(random() * 3)],
        amount: Math.floor(random() * 20_000_000),
      }));
      const provisions = Math.floor(random() * 30_000_000);
      const t = computeTotals({ lines, provisions, vat: VAT });
      const sum = (nature) => lines.filter((l) => l.nature === nature).reduce((s, l) => s + l.amount, 0);
      expect(t.prestations_ht).toBe(sum('prestation'));
      expect(t.debours).toBe(sum('debours'));
      expect(t.cautions).toBe(sum('caution'));
      expect(t.prestations_ttc).toBe(t.prestations_ht + t.vat_amount);
      expect(t.gross_total).toBe(t.prestations_ttc + t.debours + t.cautions);
      expect(t.net_to_pay).toBe(t.gross_total - provisions);
    }
  });
});
