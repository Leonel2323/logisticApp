import api from './api';
import { unwrapResponse } from './apiUtils';

/** Page de véhicules : { vehicles, pagination }. */
export function getVehicles(filters = {}) {
  return unwrapResponse(api.get('/vehicles', { params: filters }));
}

/** Indicateurs : total, par type, par statut, avec / sans chauffeur, top 5. */
export function getVehicleStats() {
  return unwrapResponse(api.get('/vehicles/stats'));
}

export function getVehicleById(id) {
  return unwrapResponse(api.get(`/vehicles/${id}`));
}

/** Page de missions du véhicule : { missions, pagination }. */
export function getVehicleMissions(id, params = {}) {
  return unwrapResponse(api.get(`/vehicles/${id}/missions`, { params }));
}

export function createVehicle(data) {
  return unwrapResponse(api.post('/vehicles', data));
}

export function updateVehicle(id, data) {
  return unwrapResponse(api.put(`/vehicles/${id}`, data));
}

export function deleteVehicle(id) {
  return unwrapResponse(api.delete(`/vehicles/${id}`));
}

/** Affecte un chauffeur (admin, supervisor) ; la note facultative est gardée au journal d'audit. */
export function assignDriver(id, { driver_id, reason }) {
  return unwrapResponse(api.post(`/vehicles/${id}/assign-driver`, { driver_id, ...(reason ? { reason } : {}) }));
}

export function unassignDriver(id, { reason } = {}) {
  return unwrapResponse(api.post(`/vehicles/${id}/unassign-driver`, reason ? { reason } : {}));
}
