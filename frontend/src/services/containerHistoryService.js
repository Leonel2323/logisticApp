import api from './api';
import { unwrapResponse } from './apiUtils';
import { fetchPdf } from './exitDocumentService';

// Historique d'un conteneur : rapport d'un mouvement (action « Voir ») et historique complet en PDF.

/** { container, movement, vehicle, driver, mission, exit_document, previous, next, span, dwell } */
export function getMovementReport(containerId, movementId) {
  return unwrapResponse(api.get(`/containers/${containerId}/movements/${movementId}`));
}

/** PDF de l'historique (Blob). `lang` : langue du document, par défaut celle du compte. */
export function fetchContainerHistoryPdf(containerId, { lang } = {}) {
  return fetchPdf(api, `/containers/${containerId}/history/pdf`, lang ? { lang } : undefined);
}
