import api from './api';
import { unwrapResponse } from './apiUtils';

// Chaque réponse est l'état complet : { notifications, unread_count, incomplete, generated_at }.

/** Notifications du compte connecté, avec leur état de lecture (gardé en base). */
export function getNotifications() {
  return unwrapResponse(api.get('/notifications'));
}

export function markNotificationsRead(ids) {
  return unwrapResponse(api.post('/notifications/read', { ids }));
}

export function markAllNotificationsRead() {
  return unwrapResponse(api.post('/notifications/read-all'));
}
