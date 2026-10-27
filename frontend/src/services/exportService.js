import api from './api';
import { unwrapResponse } from './apiUtils';
import { fetchPdf } from './exitDocumentService';

// « Mes téléchargements » (exports PDF / Excel d'un module). Le serveur vérifie les droits du
// module à chaque action ; les filtres envoyés sont ceux de l'écran du module.

/** Génère un export : { module, format: 'pdf'|'xlsx', filters } → métadonnées de l'export. */
export function createExport({ module, format, filters }) {
  return unwrapResponse(api.post('/exports', { module, format, filters }));
}

/** Exports conservés du compte : { exports, pagination }. */
export function getExports(params = {}) {
  return unwrapResponse(api.get('/exports', { params }));
}

/** Le fichier d'un export (Blob) ; une erreur garde le message du serveur. */
export function fetchExportFile(id) {
  return fetchPdf(api, `/exports/${id}/file`);
}

/** Régénère l'export avec ses filtres et les données du moment. */
export function refreshExport(id) {
  return unwrapResponse(api.post(`/exports/${id}/refresh`));
}

export function renameExport(id, name) {
  return unwrapResponse(api.patch(`/exports/${id}`, { name }));
}

export function deleteExport(id) {
  return unwrapResponse(api.delete(`/exports/${id}`));
}
