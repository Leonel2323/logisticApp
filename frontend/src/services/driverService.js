import api from './api';
import { unwrapResponse } from './apiUtils';

/** Tous les chauffeurs, triés par nom, chacun avec son véhicule actuel (vehicle_id, vehicle_plate). */
export function getDrivers() {
  return unwrapResponse(api.get('/drivers'));
}

/** Page de chauffeurs : { drivers, pagination } (filtres : status, permit_category, permit_status, search…). */
export function getDriversPage(filters = {}) {
  return unwrapResponse(api.get('/drivers', { params: filters }));
}

/** Indicateurs : total, actifs, inactifs, permis expirés et expirant bientôt, avec / sans véhicule. */
export function getDriverStats() {
  return unwrapResponse(api.get('/drivers/stats'));
}

export function getDriverById(id) {
  return unwrapResponse(api.get(`/drivers/${id}`));
}

/** Page de missions du chauffeur : { missions, pagination }. */
export function getDriverMissions(id, params = {}) {
  return unwrapResponse(api.get(`/drivers/${id}/missions`, { params }));
}

export function createDriver(data) {
  return unwrapResponse(api.post('/drivers', data));
}

export function updateDriver(id, data) {
  return unwrapResponse(api.put(`/drivers/${id}`, data));
}

export function deleteDriver(id) {
  return unwrapResponse(api.delete(`/drivers/${id}`));
}

/** Affecte un véhicule (admin, supervisor) ; la note facultative est gardée au journal d'audit. */
export function assignVehicle(id, { vehicle_id, reason }) {
  return unwrapResponse(api.post(`/drivers/${id}/assign-vehicle`, { vehicle_id, ...(reason ? { reason } : {}) }));
}

export function unassignVehicle(id, { reason } = {}) {
  return unwrapResponse(api.post(`/drivers/${id}/unassign-vehicle`, reason ? { reason } : {}));
}

/** Met hors service (admin, supervisor) : { reason, note?, until?, release_vehicle? }, tracé au journal d'audit. */
export function deactivateDriver(id, data) {
  return unwrapResponse(api.post(`/drivers/${id}/deactivate`, data));
}

/** Remet en service (admin, supervisor) ; refusé tant que le permis est échu. */
export function reactivateDriver(id) {
  return unwrapResponse(api.post(`/drivers/${id}/reactivate`));
}
