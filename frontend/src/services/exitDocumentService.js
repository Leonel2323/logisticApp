import api from './api';
import publicApi from './publicApi';
import { unwrapResponse } from './apiUtils';
import i18n from '../i18n';

// Bons de sortie des conteneurs (utilisateurs connectés) et pages publiques (lien de partage, QR).

export function getExitDocuments(containerId) {
  return unwrapResponse(api.get(`/containers/${containerId}/exit-documents`));
}

export function getExitDocument(id) {
  return unwrapResponse(api.get(`/exit-documents/${id}`));
}

/** Noms de destinations déjà utilisés, pour la saisie. */
export function getDestinationSuggestions(q) {
  return unwrapResponse(api.get('/exit-documents/destinations', { params: q ? { q } : {} }));
}

export function getShareLinks(documentId) {
  return unwrapResponse(api.get(`/exit-documents/${documentId}/links`));
}

/** { link, token, url } : le jeton n'est montré qu'ici, une seule fois. */
export function createShareLink(documentId, data) {
  return unwrapResponse(api.post(`/exit-documents/${documentId}/links`, data));
}

export function revokeShareLink(documentId, linkId) {
  return unwrapResponse(api.delete(`/exit-documents/${documentId}/links/${linkId}`));
}

/** Message d'une réponse d'erreur dont le corps est un Blob (JSON { error }). */
async function blobErrorMessage(err) {
  const blob = err.response?.data;
  if (blob instanceof Blob) {
    try {
      const body = JSON.parse(await blob.text());
      if (body?.error) return body.error;
    } catch {
      // corps illisible : message générique ci-dessous
    }
  }
  if (!err.response) return i18n.t('common:errors.network');
  return i18n.t('common:errors.generic');
}

export async function fetchPdf(client, url, params) {
  try {
    const response = await client.get(url, { params, responseType: 'blob' });
    return response.data;
  } catch (err) {
    const error = new Error(await blobErrorMessage(err));
    error.status = err.response?.status;
    throw error;
  }
}

/** PDF d'un bon (Blob). `lang` : langue du document, par défaut celle du compte. */
export function fetchExitDocumentPdf(id, { lang } = {}) {
  return fetchPdf(api, `/exit-documents/${id}/pdf`, lang ? { lang } : undefined);
}

// ─── Public ───

/** Bon ouvert par un lien de partage : { document_number, status, sections, expires_at, … }. */
export function getSharedDocument(token, { lang } = {}) {
  return unwrapResponse(publicApi.get(`/public/exit-documents/${token}`, { params: lang ? { lang } : undefined }));
}

export function fetchSharedPdf(token, { lang } = {}) {
  return fetchPdf(publicApi, `/public/exit-documents/${token}/pdf`, lang ? { lang } : undefined);
}

/** Vérification du QR : { document_number, status, container_number, … }, 404 si faux. */
export function verifyExitDocument(number, code) {
  return unwrapResponse(publicApi.get(`/public/exit-documents/verify/${number}/${code}`));
}
