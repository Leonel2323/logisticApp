import api from './api';
import { unwrapResponse } from './apiUtils';

function postExcel(file, mode) {
  const form = new FormData();
  form.append('file', file);
  return unwrapResponse(api.post('/imports/excel', form, { params: { mode } }));
}

/** Analyse le fichier sans rien enregistrer. */
export function previewExcelImport(file) {
  return postExcel(file, 'preview');
}

/** Importe réellement le fichier. */
export function commitExcelImport(file) {
  return postExcel(file, 'commit');
}

// ---------------------------------------------------------------------------
// Fichiers conservés (historique des téléversements)
// ---------------------------------------------------------------------------

/** Envoie et analyse un fichier .xlsx ou .pdf ; il est conservé dans l'historique. → le fichier avec son aperçu. */
export function uploadImportFile(file) {
  const form = new FormData();
  form.append('file', file);
  return unwrapResponse(api.post('/imports/files', form));
}

/** Importe un fichier analysé, depuis la copie conservée. */
export function commitImportFile(id) {
  return unwrapResponse(api.post(`/imports/files/${id}/import`));
}

/** Page de l'historique : { files, pagination }. */
export function getImportFiles(filters = {}) {
  return unwrapResponse(api.get('/imports/files', { params: filters }));
}

export function getImportFileStats() {
  return unwrapResponse(api.get('/imports/files/stats'));
}

/** Fichier avec son aperçu (reprendre un import). */
export function getImportFile(id) {
  return unwrapResponse(api.get(`/imports/files/${id}`));
}

/** Comptes avec qui partager (accès à l'import). */
export function getImportRecipients(search) {
  return unwrapResponse(api.get('/imports/recipients', { params: search ? { search } : {} }));
}

export function shareImportFile(id, userIds) {
  return unwrapResponse(api.post(`/imports/files/${id}/shares`, { user_ids: userIds }));
}

export function unshareImportFile(id, userId) {
  return unwrapResponse(api.delete(`/imports/files/${id}/shares/${userId}`));
}

export function deleteImportFile(id) {
  return unwrapResponse(api.delete(`/imports/files/${id}`));
}

/**
 * Télécharge le fichier tel qu'il a été téléversé (contenu binaire). Un refus du serveur arrive
 * lui aussi en binaire : son message JSON est relu pour l'afficher tel quel.
 * @returns {Promise<Blob>}
 */
export async function downloadImportFile(id) {
  try {
    const { data } = await api.get(`/imports/files/${id}/download`, { responseType: 'blob' });
    return data;
  } catch (err) {
    const body = err.response?.data;
    if (body instanceof Blob) {
      let message = null;
      try {
        message = JSON.parse(await body.text())?.error ?? null;
      } catch {
        // Corps illisible : message générique ci-dessous.
      }
      const error = new Error(message || 'Téléchargement impossible. Réessayez.');
      error.status = err.response.status;
      throw error;
    }
    return unwrapResponse(Promise.reject(err));
  }
}
