import api from './api';
import { unwrapResponse } from './apiUtils';

export function getContainers(filters = {}) {
  return unwrapResponse(api.get('/containers', { params: filters }));
}

export function getContainerById(id) {
  return unwrapResponse(api.get(`/containers/${id}`));
}

export function createContainer(data) {
  return unwrapResponse(api.post('/containers', data));
}

export function updateContainer(id, data) {
  return unwrapResponse(api.put(`/containers/${id}`, data));
}

export function deleteContainer(id) {
  return unwrapResponse(api.delete(`/containers/${id}`));
}

export function markContainerProcessed(id, data = {}) {
  return unwrapResponse(api.post(`/containers/${id}/mark-processed`, data));
}

/** Annule un traitement fait par erreur (admin, supervisor) ; le motif est obligatoire. */
export function cancelContainerProcessing(id, reason) {
  return unwrapResponse(api.post(`/containers/${id}/cancel-processing`, { reason }));
}

export function getContainerMovements(id) {
  return unwrapResponse(api.get(`/containers/${id}/movements`));
}

/** Indicateurs de la liste : { total, by_state: { PLEIN, VIDE }, pending }. */
export function getContainerListStats() {
  return unwrapResponse(api.get('/containers/stats'));
}
