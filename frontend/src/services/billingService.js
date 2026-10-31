import api from './api';
import publicApi from './publicApi';
import { fetchPdf } from './exitDocumentService';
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

// Dossiers DEB et leurs lignes. Création, modification et annulation renvoient la fiche relue ; une ligne
// écrite est renvoyée seule (la fiche est ensuite rechargée).
export const getBillingFiles = (filters) => unwrapResponse(api.get('/billing-files', { params: compactFilters(filters) }));
export const getBillingFile = (id) => unwrapResponse(api.get(`/billing-files/${id}`));
export const createBillingFile = (data) => unwrapResponse(api.post('/billing-files', data));
export const updateBillingFile = (id, data) => unwrapResponse(api.put(`/billing-files/${id}`, data));
export const cancelBillingFile = (id, reason) => unwrapResponse(api.post(`/billing-files/${id}/cancel`, { reason }));
export const addFileLine = (fileId, data) => unwrapResponse(api.post(`/billing-files/${fileId}/lines`, data));
export const updateFileLine = (fileId, lineId, data) => unwrapResponse(api.put(`/billing-files/${fileId}/lines/${lineId}`, data));
export const removeFileLine = (fileId, lineId) => unwrapResponse(api.delete(`/billing-files/${fileId}/lines/${lineId}`));

// Encaissements : saisis depuis le dossier (responsables), annulés avec un motif (admin).
export const createReceipt = (fileId, data) => unwrapResponse(api.post(`/billing-files/${fileId}/receipts`, data));
export const reverseReceipt = (id, reason) => unwrapResponse(api.post(`/receipts/${id}/reverse`, { reason }));

// Factures : aperçu et émission depuis le dossier ; liste, fiche, PDF, annulation (admin) ; vérification publique.
export const getInvoicePreview = (fileId) => unwrapResponse(api.get(`/billing-files/${fileId}/invoice-preview`));
export const issueInvoice = (fileId, data) => unwrapResponse(api.post(`/billing-files/${fileId}/invoices`, data));
export const getInvoices = (filters) => unwrapResponse(api.get('/invoices', { params: compactFilters(filters) }));
export const getInvoice = (id) => unwrapResponse(api.get(`/invoices/${id}`));
export const cancelInvoice = (id, reason) => unwrapResponse(api.post(`/invoices/${id}/cancel`, { reason }));
/** PDF d'une facture (Blob), dans la langue du compte sauf demande contraire. */
export const fetchInvoicePdf = (id, { lang } = {}) => fetchPdf(api, `/invoices/${id}/pdf`, lang ? { lang } : undefined);
/** Vérification du QR : { number, status, is_specimen, client_name, … }, 404 si faux. */
export const verifyInvoice = (number, code) => unwrapResponse(publicApi.get(`/public/invoices/verify/${number}/${code}`));

/** Plan comptable (lecture pour tous) : choix du compte d'un libellé. */
export const getAccounts = () => unwrapResponse(api.get('/chart-of-accounts'));
