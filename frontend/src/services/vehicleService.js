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

/** Page de missions du véhicule : { missions, pagination } ; params.order : desc (défaut) ou asc. */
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

const withReason = (reason) => (reason ? { reason } : {});

/**
 * Termine la mission en cours (admin, supervisor, operator) : le véhicule redevient disponible.
 * `missionId` : la mission affichée (refus 409 si une autre est en cours). → { vehicle, mission }
 */
export function endMission(id, { missionId, reason } = {}) {
  return unwrapResponse(api.post(`/vehicles/${id}/end-mission`, { ...(missionId ? { mission_id: missionId } : {}), ...withReason(reason) }));
}

/** Met en maintenance un véhicule disponible (admin, supervisor). */
export function startMaintenance(id, { reason } = {}) {
  return unwrapResponse(api.post(`/vehicles/${id}/maintenance`, withReason(reason)));
}

/** Fin de maintenance confirmée : le véhicule redevient disponible. */
export function endMaintenance(id, { reason } = {}) {
  return unwrapResponse(api.post(`/vehicles/${id}/end-maintenance`, withReason(reason)));
}

/** Rattache une ancienne remorque à un tracteur ; elle est ensuite archivée. → { tractor, trailer, previous_driver_id } */
export function attachToTractor(id, { tractorId, reason } = {}) {
  return unwrapResponse(api.post(`/vehicles/${id}/attach-to-tractor`, { tractor_id: tractorId, ...withReason(reason) }));
}
