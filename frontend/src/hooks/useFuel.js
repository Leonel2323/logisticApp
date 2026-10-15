import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as fuelService from '../services/fuelService';
import { retryUnlessNotFound } from './queryRetry';

// Clés : l'id du détail est normalisé en texte ("7" depuis l'URL, 7 depuis l'API).
export const FUEL_LIST_KEY = ['fuel-transactions'];
export const FUEL_ANOMALIES_KEY = ['fuel-anomalies'];
export const FUEL_STATS_KEY = ['fuel-stats'];
export const FUEL_STATIONS_KEY = ['fuel-stations'];
export const FUEL_VEHICLE_STATS_KEY = ['fuel-vehicle-stats'];
export const fuelKey = (id) => ['fuel-transaction', String(id)];

// Une écriture change les listes, les KPIs (calculés sur les voisins : un ticket antérieur
// modifie la distance du suivant), les anomalies, les stations et les véhicules (compteur,
// « a du carburant » qui bloque leur suppression).
const FUEL_DEPENDENTS = [FUEL_LIST_KEY, FUEL_ANOMALIES_KEY, FUEL_STATS_KEY, FUEL_STATIONS_KEY, FUEL_VEHICLE_STATS_KEY, ['vehicles'], ['vehicle']];

function invalidateDependents(queryClient) {
  FUEL_DEPENDENTS.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
  // Toutes les fiches : la distance et les coûts d'une transaction dépendent de ses voisines.
  queryClient.invalidateQueries({ queryKey: ['fuel-transaction'] });
}

export function useFuelTransactions(filters = {}, { enabled = true } = {}) {
  return useQuery({
    queryKey: [...FUEL_LIST_KEY, filters],
    queryFn: () => fuelService.getFuelTransactions(filters),
    enabled,
    // Changement de page ou de filtre : la liste affichée reste en place.
    placeholderData: keepPreviousData,
  });
}

/** Transactions suspectes (admin, supervisor) ; `enabled` à false pour les autres rôles. */
export function useFuelAnomalies(filters = {}, { enabled = true } = {}) {
  return useQuery({
    queryKey: [...FUEL_ANOMALIES_KEY, filters],
    queryFn: () => fuelService.getFuelAnomalies(filters),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** KPIs sur les filtres de la liste (sans pagination). */
export function useFuelStats(filters = {}) {
  return useQuery({
    queryKey: [...FUEL_STATS_KEY, filters],
    queryFn: () => fuelService.getFuelStats(filters),
    placeholderData: keepPreviousData,
  });
}

/** KPIs d'un véhicule et son dernier relevé (formulaire, fiche véhicule). */
export function useVehicleFuelStats(vehicleId, { months, enabled = true } = {}) {
  const params = months ? { months } : {};
  return useQuery({
    queryKey: [...FUEL_VEHICLE_STATS_KEY, String(vehicleId), params],
    queryFn: () => fuelService.getVehicleFuelStats(vehicleId, params),
    enabled: enabled && Boolean(vehicleId),
    retry: retryUnlessNotFound,
  });
}

export function useFuelStations({ enabled = true } = {}) {
  return useQuery({
    queryKey: FUEL_STATIONS_KEY,
    queryFn: fuelService.getFuelStations,
    enabled,
    // Change rarement ; une écriture l'invalide de toute façon.
    staleTime: 60_000,
  });
}

export function useFuelTransaction(id) {
  return useQuery({
    queryKey: fuelKey(id),
    queryFn: () => fuelService.getFuelTransactionById(id),
    enabled: Boolean(id),
    retry: retryUnlessNotFound,
  });
}

// Écritures : le hook tient le cache à jour, l'écran choisit son message (toast, erreur sous
// le bon champ ou dans la fenêtre), pour qu'une erreur ne s'affiche jamais deux fois.

export function useCreateFuelTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data) => fuelService.createFuelTransaction(data),
    onSuccess: () => invalidateDependents(queryClient),
  });
}

export function useUpdateFuelTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => fuelService.updateFuelTransaction(id, data),
    onSuccess: () => invalidateDependents(queryClient),
  });
}

export function useDeleteFuelTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => fuelService.deleteFuelTransaction(id),
    onSuccess: (_result, id) => {
      // Retiré plutôt qu'invalidé : le recharger donnerait un 404.
      queryClient.removeQueries({ queryKey: fuelKey(id), exact: true });
      invalidateDependents(queryClient);
    },
  });
}

/** Export CSV : variables = filtres ; résultat = { blob, filename }. */
export function useExportFuel() {
  return useMutation({ mutationFn: (filters) => fuelService.exportFuelCsv(filters) });
}
