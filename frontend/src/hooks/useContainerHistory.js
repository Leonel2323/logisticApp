import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getMovementReport } from '../services/containerHistoryService';
import { containerKey } from './useContainers';
import { retryUnlessNotFound } from './queryRetry';

// Rapport d'un mouvement, rangé sous la fiche du conteneur : une sortie, un retour ou une annulation
// invalide la fiche, donc aussi les rapports déjà lus.
export const movementReportKey = (containerId, movementId) => [...containerKey(containerId), 'movement', String(movementId)];

/** Rapport d'un mouvement (action « Voir »). Passer d'un mouvement à l'autre garde l'ancien affiché pendant la lecture. */
export function useMovementReport(containerId, movementId) {
  return useQuery({
    queryKey: movementReportKey(containerId, movementId),
    queryFn: () => getMovementReport(containerId, movementId),
    enabled: Boolean(containerId && movementId),
    placeholderData: keepPreviousData,
    retry: retryUnlessNotFound,
  });
}
