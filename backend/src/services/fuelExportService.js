const { toCsv } = require('../utils/csv');
const { todayInDouala } = require('../validations/dates');
const { ANOMALY_CODES } = require('../constants/fuel');

// Export CSV des transactions de carburant (mêmes filtres que la liste, sans pagination).

const ANOMALY_LABELS = {
  [ANOMALY_CODES.HIGH_CONSUMPTION]: 'Surconsommation',
  [ANOMALY_CODES.HIGH_PRICE]: 'Prix du litre élevé',
};

const frDate = (day) => (day ? String(day).split('-').reverse().join('/') : null);

const COLUMNS = [
  { label: 'Date', value: (t) => frDate(t.transaction_date) },
  { label: 'Véhicule', value: (t) => t.vehicle?.plate_number ?? null },
  { label: 'Quantité (L)', value: (t) => t.quantity_liters },
  { label: 'Montant (FCFA)', value: (t) => t.amount },
  { label: 'Coût par litre (FCFA)', value: (t) => t.cost_per_liter },
  { label: 'Kilométrage (km)', value: (t) => t.mileage },
  { label: 'Distance (km)', value: (t) => t.distance_km },
  { label: 'Coût par km (FCFA)', value: (t) => t.cost_per_km },
  { label: 'Consommation (L/100 km)', value: (t) => t.consumption_l_per_100km },
  { label: 'Station', value: (t) => t.station },
  { label: 'Saisi par', value: (t) => t.recorded_by },
];

const ANOMALIES_COLUMN = {
  label: 'Anomalies',
  value: (t) => (t.anomalies ?? []).map((anomaly) => ANOMALY_LABELS[anomaly.code] ?? anomaly.code).join(' | '),
};

/**
 * @param {object[]} transactions - Transactions enrichies (fuelModel.exportRows).
 * @param {{ withAnomalies?: boolean }} [options] - Colonne des anomalies : responsables seulement.
 */
function buildFuelCsv(transactions, { withAnomalies = false } = {}) {
  return toCsv(withAnomalies ? [...COLUMNS, ANOMALIES_COLUMN] : COLUMNS, transactions);
}

/** « carburant_2026-04-01_2026-04-30.csv », sinon la date du jour à Douala. */
function exportFileName({ date_from: from, date_to: to } = {}, now = new Date()) {
  if (from && to) return `carburant_${from}_${to}.csv`;
  if (from) return `carburant_depuis_${from}.csv`;
  if (to) return `carburant_jusqu-au_${to}.csv`;
  return `carburant_${todayInDouala(now)}.csv`;
}

module.exports = { buildFuelCsv, exportFileName };
