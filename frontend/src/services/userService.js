import api from './api';
import { unwrapResponse } from './apiUtils';

// Gestion des comptes (admin ; lecture aussi pour le supervisor). Pas de suppression :
// un compte se désactive (PATCH is_active).

export function getUsers(filters = {}) {
  return unwrapResponse(api.get('/users', { params: filters }));
}

/** Indicateurs des cartes : total, actifs, désactivés, mot de passe temporaire, import délégué, par rôle. */
export function getUserStats() {
  return unwrapResponse(api.get('/users/stats'));
}

export function createUser(data) {
  return unwrapResponse(api.post('/users', data));
}

export function updateUser(id, data) {
  return unwrapResponse(api.patch(`/users/${id}`, data));
}

export function resetUserPassword(id, temporaryPassword) {
  return unwrapResponse(api.post(`/users/${id}/reset-password`, { temporary_password: temporaryPassword }));
}
