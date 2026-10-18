import api from './api';
import { unwrapResponse } from './apiUtils';

// Taille de page maximale acceptée par GET /clients.
const MAX_PAGE_SIZE = 100;

// Un filtre vide (champ de recherche effacé, « Tous les types ») n'est pas
// envoyé : le backend refuse ?search= et ?type= vides (400).
function compactFilters(filters) {
  return Object.fromEntries(
    Object.entries(filters)
      .map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value])
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
  );
}

/** Page de clients : { clients, pagination: { page, limit, total, totalPages } }. */
export function getClients(filters = {}) {
  return unwrapResponse(api.get('/clients', { params: compactFilters(filters) }));
}

/** Liste pour les listes déroulantes (ClientSelect, BookingSelect…) : un tableau. */
export async function getClientOptions() {
  const { clients } = await unwrapResponse(api.get('/clients', { params: { limit: MAX_PAGE_SIZE } }));
  return clients;
}

/** Détail : le client et son nombre de bookings (bookings_count). */
export function getClientById(id) {
  return unwrapResponse(api.get(`/clients/${id}`));
}

export function createClient(data) {
  return unwrapResponse(api.post('/clients', data));
}

export function updateClient(id, data) {
  return unwrapResponse(api.put(`/clients/${id}`, data));
}

export function deleteClient(id) {
  return unwrapResponse(api.delete(`/clients/${id}`));
}

/** Indicateurs de la liste : { total, by_type: { intermediaire, imp_exp, hinterland, particulier } }. */
export function getClientListStats() {
  return unwrapResponse(api.get('/clients/stats'));
}
