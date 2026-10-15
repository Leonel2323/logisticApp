import { describe, expect, it } from 'vitest';
import {
  ANOMALY_CODES,
  FUEL_MAX_LITERS,
  anomalyLabel,
  formatCompactFcfa,
  formatConsumption,
  formatCostPerLiter,
  formatFcfa,
  formatLiters,
  parseDecimal,
  round2,
} from '../fuel';

// Espaces de Intl en français : fine insécable (milliers) ; insécable avant l'unité.
const NNBSP = '\u202f';
const NBSP = '\u00a0';

describe('formats', () => {
  it('formats litres, francs and ratios in French, the unit never alone on its line', () => {
    expect(formatLiters(1200.5)).toBe(`1${NNBSP}200,5${NBSP}L`);
    expect(formatFcfa(99600)).toBe(`99${NNBSP}600${NBSP}FCFA`);
    expect(formatFcfa(826.56)).toBe(`826,56${NBSP}FCFA`);
    expect(formatCostPerLiter(826.5)).toBe(`826,5${NBSP}FCFA/L`);
    expect(formatConsumption(30.13)).toBe(`30,13${NBSP}L/100${NBSP}km`);
  });

  it('returns null for an unknown value (never « NaN » nor « 0 »)', () => {
    [formatLiters, formatFcfa, formatCostPerLiter, formatConsumption, formatCompactFcfa].forEach((format) => {
      expect(format(null)).toBeNull();
      expect(format(undefined)).toBeNull();
    });
  });

  it('shortens large amounts for the KPI cards only from one million', () => {
    expect(formatCompactFcfa(999999)).toBe(`999${NNBSP}999${NBSP}FCFA`);
    expect(formatCompactFcfa(12345678)).toBe(`12,35${NBSP}M${NBSP}FCFA`);
    expect(formatCompactFcfa(2500000000)).toBe(`2,5${NBSP}Md${NBSP}FCFA`);
    expect(formatCompactFcfa(1036255)).toBe(`1,04${NBSP}M${NBSP}FCFA`);
  });
});

describe('parseDecimal', () => {
  it.each([
    ['120,5', 120.5],
    ['120.5', 120.5],
    [' 1 000,25 ', 1000.25],
    [`1${NNBSP}000`, 1000],
    [`99${NBSP}600`, 99600],
    ['0', 0],
  ])('reads %j as %j', (text, expected) => {
    expect(parseDecimal(text)).toBe(expected);
  });

  it.each(['', '   ', null, undefined])('reads %j as empty (null)', (text) => {
    expect(parseDecimal(text)).toBeNull();
  });

  it.each(['abc', '12,5,3', '1.2.3', '12a', '--3', '1e5'])('reads %j as invalid (NaN)', (text) => {
    expect(parseDecimal(text)).toBeNaN();
  });
});

describe('anomalies', () => {
  it('names each anomaly with its ratio', () => {
    expect(anomalyLabel({ code: ANOMALY_CODES.HIGH_CONSUMPTION, ratio: 2.3 })).toBe(`Surconsommation ×2,3`);
    expect(anomalyLabel({ code: ANOMALY_CODES.HIGH_PRICE, ratio: 1.6 })).toBe('Prix du litre ×1,6');
    expect(anomalyLabel({ code: 'inconnue', ratio: 3 })).toBe('Transaction suspecte');
  });

  it('keeps the same maximum as the server', () => {
    expect(FUEL_MAX_LITERS).toBe(1000);
  });
});

describe('round2', () => {
  it('rounds half up without binary errors', () => {
    expect(round2(30.125)).toBe(30.13);
    expect(round2(24.025)).toBe(24.03);
    expect(round2(826.5560165975104)).toBe(826.56);
    expect(round2(249)).toBe(249);
    expect(round2(null)).toBeNull();
    expect(round2(Number.NaN)).toBeNull();
  });
});
