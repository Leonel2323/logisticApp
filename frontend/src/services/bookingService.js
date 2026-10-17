import api from './api';
import { unwrapResponse } from './apiUtils';

export function getBookings(filters = {}) {
  return unwrapResponse(api.get('/bookings', { params: filters }));
}

export function getBookingById(id) {
  return unwrapResponse(api.get(`/bookings/${id}`));
}

export function createBooking(data) {
  return unwrapResponse(api.post('/bookings', data));
}

export function updateBooking(id, data) {
  return unwrapResponse(api.put(`/bookings/${id}`, data));
}

export function deleteBooking(id) {
  return unwrapResponse(api.delete(`/bookings/${id}`));
}

export function getBookingStats(id) {
  return unwrapResponse(api.get(`/bookings/${id}/stats`));
}

export function getShippingCompanies() {
  return unwrapResponse(api.get('/bookings/shipping-companies'));
}

/** Indicateurs de la liste : { total, by_status, remaining_containers, late_containers }. */
export function getBookingListStats() {
  return unwrapResponse(api.get('/bookings/stats'));
}

/** Lit un document (Excel ou PDF généré) pour pré-remplir une création ; rien n'est enregistré. */
export function readBookingDocument(file) {
  const form = new FormData();
  form.append('file', file);
  return unwrapResponse(api.post('/bookings/import-document', form));
}
