import api from './api';
import { unwrapResponse } from './apiUtils';

/** Page de transactions : { transactions, pagination }. */
export function getFuelTransactions(filters = {}) {
  return unwrapResponse(api.get('/fuel', { params: filters }));
}

/** Transactions suspectes (admin, supervisor) : { transactions, pagination }. */
export function getFuelAnomalies(filters = {}) {
  return unwrapResponse(api.get('/fuel/anomalies', { params: filters }));
}

/** KPIs sur les mêmes filtres que la liste (sans pagination). */
export function getFuelStats(filters = {}) {
  return unwrapResponse(api.get('/fuel/stats', { params: filters }));
}

/** KPIs d'un véhicule, dernier relevé et évolution mensuelle. */
export function getVehicleFuelStats(vehicleId, params = {}) {
  return unwrapResponse(api.get(`/fuel/stats/vehicle/${vehicleId}`, { params }));
}

/** Stations connues, les plus utilisées d'abord : [{ name, count }]. */
export async function getFuelStations() {
  const data = await unwrapResponse(api.get('/fuel/stations'));
  return data?.stations ?? [];
}

export function getFuelTransactionById(id) {
  return unwrapResponse(api.get(`/fuel/${id}`));
}

export function createFuelTransaction(data) {
  return unwrapResponse(api.post('/fuel', data));
}

export function updateFuelTransaction(id, data) {
  return unwrapResponse(api.put(`/fuel/${id}`, data));
}

export function deleteFuelTransaction(id) {
  return unwrapResponse(api.delete(`/fuel/${id}`));
}

/** « attachment; filename="carburant_….csv" » → nom du fichier. */
function filenameOf(disposition) {
  return /filename="([^"]+)"/.exec(disposition ?? '')?.[1] ?? null;
}

/**
 * Export CSV des transactions filtrées (toutes les pages).
 * @returns {Promise<{ blob: Blob, filename: string }>}
 */
export async function exportFuelCsv(filters = {}) {
  try {
    const response = await api.get('/fuel/export', { params: filters, responseType: 'blob' });
    return { blob: response.data, filename: filenameOf(response.headers?.['content-disposition']) ?? 'carburant.csv' };
  } catch (err) {
    // Une erreur (400, 403…) arrive en JSON mais lue comme un fichier : on relit son message.
    const body = err.response?.data;
    if (body instanceof Blob) {
      try {
        err.response.data = JSON.parse(await body.text());
      } catch {
        err.response.data = null;
      }
    }
    return unwrapResponse(Promise.reject(err));
  }
}
