import api from './api';
import { unwrapResponse } from './apiUtils';

// Facturation : paramètres versionnés, tiers payés, catalogue des libellés (voir backend/API.md).

// Un filtre vide n'est pas envoyé : le serveur refuse ?search= ou ?kind= vides (400).
function compactFilters(filters = {}) {
  return Object.fromEntries(
    Object.entries(filters)
      .map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value])
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
  );
}

/** { today, vat, alert_thresholds, legal_identity, billing_start_date } : valeur en vigueur et changement programmé. */
export const getSettings = () => unwrapResponse(api.get('/settings'));

/** Versions d'un paramètre, la plus récente d'abord. */
export async function getSettingHistory(key) {
  const { versions } = await unwrapResponse(api.get(`/settings/${key}/history`));
  return versions;
}

/** Nouvelle version datée d'un paramètre (admin). */
export const saveSetting = (key, value, effectiveFrom) =>
  unwrapResponse(api.post(`/settings/${key}`, { value, effective_from: effectiveFrom }));

export const getThirdParties = (filters) => unwrapResponse(api.get('/third-parties', { params: compactFilters(filters) }));
export const createThirdParty = (data) => unwrapResponse(api.post('/third-parties', data));
export const updateThirdParty = (id, data) => unwrapResponse(api.put(`/third-parties/${id}`, data));
export const deleteThirdParty = (id) => unwrapResponse(api.delete(`/third-parties/${id}`));

export const getBillingItems = (filters) => unwrapResponse(api.get('/billing-items', { params: compactFilters(filters) }));
export const createBillingItem = (data) => unwrapResponse(api.post('/billing-items', data));
export const updateBillingItem = (id, data) => unwrapResponse(api.put(`/billing-items/${id}`, data));
export const deleteBillingItem = (id) => unwrapResponse(api.delete(`/billing-items/${id}`));

/** Plan comptable (lecture pour tous) : choix du compte d'un libellé. */
export const getAccounts = () => unwrapResponse(api.get('/chart-of-accounts'));
