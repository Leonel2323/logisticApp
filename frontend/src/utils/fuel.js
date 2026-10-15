// Carburant : mêmes bornes que le serveur (backend/src/constants/fuel.js) et formats français.

export const FUEL_MAX_LITERS = 1000;
export const FUEL_MAX_AMOUNT = 9999999999999.99;
export const FUEL_MAX_MILEAGE = 9999999;
export const FUEL_STATION_MAX_LENGTH = 100;

export const ANOMALY_CODES = Object.freeze({
  HIGH_CONSUMPTION: 'consommation_elevee',
  HIGH_PRICE: 'prix_litre_eleve',
});

const DECIMAL = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const COMPACT = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 2 });
const NBSP = '\u00a0';

const known = (value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));

/** Arrondi à 2 décimales sans l'erreur binaire de x * 100 (30,125 → 30,13). */
export function round2(value) {
  if (!known(value)) return null;
  const text = String(Number(value));
  if (/e/i.test(text)) return Math.round(Number(value) * 100) / 100;
  return Number(`${Math.round(Number(`${text}e2`))}e-2`);
}

/** Nombre français à 2 décimales au plus (« 1 200,5 »), sans unité. */
export const formatNumber = (value) => (known(value) ? DECIMAL.format(Number(value)) : null);

// L'unité est liée au nombre par une espace insécable : jamais seule en début de ligne.
const withUnit = (unit) => (value) => (known(value) ? `${DECIMAL.format(Number(value))}${NBSP}${unit}` : null);

export const formatLiters = withUnit('L');
export const formatFcfa = withUnit('FCFA');
export const formatCostPerLiter = withUnit('FCFA/L');
export const formatCostPerKm = withUnit('FCFA/km');
export const formatConsumption = withUnit(`L/100${NBSP}km`);

/** Montant d'une carte d'indicateur : abrégé à partir d'un million (« 12,3 M FCFA »). */
export function formatCompactFcfa(value) {
  if (!known(value)) return null;
  const number = Number(value);
  if (Math.abs(number) < 1_000_000) return formatFcfa(number);
  return `${COMPACT.format(number).replace(/\s/g, NBSP)}${NBSP}FCFA`;
}

/**
 * Saisie d'un nombre décimal à la française : « 120,5 », « 120.5 », « 1 000,25 ».
 * @returns {number|null} null si vide, NaN si la saisie n'est pas un nombre.
 */
export function parseDecimal(text) {
  if (text === null || text === undefined) return null;
  const compact = String(text).replace(/[\s\u00a0\u202f]/g, '');
  if (!compact) return null;
  if (!/^\d+([.,]\d+)?$/.test(compact)) return Number.NaN;
  return Number(compact.replace(',', '.'));
}

const ANOMALY_NAMES = {
  [ANOMALY_CODES.HIGH_CONSUMPTION]: 'Surconsommation',
  [ANOMALY_CODES.HIGH_PRICE]: 'Prix du litre',
};

/** « Surconsommation ×2,3 » : nom court et écart à la moyenne. */
export function anomalyLabel(anomaly) {
  const name = ANOMALY_NAMES[anomaly?.code];
  if (!name) return 'Transaction suspecte';
  return known(anomaly.ratio) ? `${name} ×${DECIMAL.format(anomaly.ratio)}` : name;
}
