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

/**
 * Sortie du conteneur (OUT) et émission de son bon : { container, exit_document }.
 * data : véhicule, chauffeur, destination, motif, navire (export), traité oui/non.
 */
export function exitContainer(id, data) {
  return unwrapResponse(api.post(`/containers/${id}/exit`, data));
}

/** Retour sur le parc d'un conteneur sorti sans être traité. */
export function returnContainer(id, data = {}) {
  return unwrapResponse(api.post(`/containers/${id}/return`, data));
}

/** Marque traité un conteneur déjà sorti (sans nouveau mouvement). */
export function markContainerTreated(id) {
  return unwrapResponse(api.post(`/containers/${id}/mark-treated`, {}));
}

/** Annule la dernière sortie d'un conteneur sorti (admin, supervisor) ; le motif est obligatoire. */
export function cancelContainerExit(id, reason) {
  return unwrapResponse(api.post(`/containers/${id}/cancel-exit`, { reason }));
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
