import api from './api';
import { unwrapResponse } from './apiUtils';

// Brouillons de création (« Continuer plus tard ») : ceux du compte connecté seulement.

export function getDrafts(resource) {
  return unwrapResponse(api.get('/drafts', { params: resource ? { resource } : {} }));
}

export function getDraft(id) {
  return unwrapResponse(api.get(`/drafts/${id}`));
}

export function createDraft(data) {
  return unwrapResponse(api.post('/drafts', data));
}

export function updateDraft(id, data) {
  return unwrapResponse(api.put(`/drafts/${id}`, data));
}

export function deleteDraft(id) {
  return unwrapResponse(api.delete(`/drafts/${id}`));
}
