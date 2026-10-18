import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as vehicleService from '../services/vehicleService';
import { DRIVERS_KEY, DRIVER_STATS_KEY } from './useDrivers';
import { useDebouncedValue } from './useDebouncedValue';
import { retryUnlessNotFound } from './queryRetry';

// Clé du détail : l'id arrive en texte depuis l'URL ("7") et en nombre depuis l'API (7).
// Normalisé, sinon une mutation ne retrouve pas le détail en cache. Ses missions sont
// rangées dessous : invalider la fiche rafraîchit aussi son historique.
export const vehicleKey = (id) => ['vehicle', String(id)];
export const VEHICLE_STATS_KEY = ['vehicle-stats'];

// Ce qui dépend d'un véhicule : les listes (toutes pages et filtres), les indicateurs et les
// chauffeurs (listes, indicateurs et fiches : chacun y porte son véhicule actuel).
const VEHICLE_DEPENDENTS = [['vehicles'], VEHICLE_STATS_KEY, DRIVERS_KEY, DRIVER_STATS_KEY, ['driver']];

function invalidateDependents(queryClient, id) {
  VEHICLE_DEPENDENTS.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
  if (id !== undefined) queryClient.invalidateQueries({ queryKey: vehicleKey(id) });
}

export function useVehicles(filters = {}, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['vehicles', filters],
    queryFn: () => vehicleService.getVehicles(filters),
    enabled,
    // Changement de page ou de filtre : la liste affichée reste en place.
    placeholderData: keepPreviousData,
  });
}

const SEARCH_RESULTS = 50;

/**
 * Véhicules sans chauffeur, recherche côté serveur (plaque, marque, modèle) : données d'un
 * Combobox d'affectation, sans limite au nombre de véhicules.
 */
export function useFreeVehicles({ enabled = true } = {}) {
  return useVehicleSearch({ enabled, filters: { has_driver: false } });
}

/**
 * Recherche de véhicules côté serveur (plaque, marque, modèle, chauffeur) pour un Combobox :
 * la flotte n'est pas bornée, la liste déroulante n'en montre que les 50 premiers trouvés.
 * @param {{ enabled?: boolean, filters?: Object }} [options] - filtres fixes (ex. has_driver).
 */
export function useVehicleSearch({ enabled = true, filters = {} } = {}) {
  const [query, setQuery] = useState('');
  const search = useDebouncedValue(query.trim(), 250);
  const result = useVehicles({ ...filters, limit: SEARCH_RESULTS, ...(search && { search }) }, { enabled });
  return {
    vehicles: result.data?.vehicles ?? [],
    total: result.data?.pagination?.total ?? 0,
    isLoading: result.isLoading,
    isError: result.isError,
    refetch: result.refetch,
    // Saisie pas encore envoyée (attente de frappe) ou réponse en route : les résultats
    // affichés ne correspondent pas encore à la saisie.
    searching: result.isFetching || query.trim() !== search,
    onSearch: setQuery,
  };
}

export function useVehicleStats() {
  return useQuery({ queryKey: VEHICLE_STATS_KEY, queryFn: vehicleService.getVehicleStats });
}

export function useVehicle(id) {
  return useQuery({
    queryKey: vehicleKey(id),
    queryFn: () => vehicleService.getVehicleById(id),
    enabled: Boolean(id),
    retry: retryUnlessNotFound,
  });
}

export function useVehicleMissions(id, params = {}) {
  return useQuery({
    queryKey: [...vehicleKey(id), 'missions', params],
    queryFn: () => vehicleService.getVehicleMissions(id, params),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
    retry: retryUnlessNotFound,
  });
}

// Écritures : comme pour les conteneurs, le hook tient le cache à jour et l'écran choisit son
// message (toast de succès, erreur sous le bon champ ou dans la fenêtre), pour qu'une erreur
// ne s'affiche jamais deux fois.

export function useCreateVehicle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data) => vehicleService.createVehicle(data),
    onSuccess: () => invalidateDependents(queryClient),
  });
}

export function useUpdateVehicle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => vehicleService.updateVehicle(id, data),
    onSuccess: (_result, { id }) => {
      invalidateDependents(queryClient, id);
      // Les fiches conteneurs nomment le véhicule de chaque mouvement (plaque modifiée).
      queryClient.invalidateQueries({ queryKey: ['container'] });
    },
  });
}

export function useDeleteVehicle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => vehicleService.deleteVehicle(id),
    onSuccess: (_result, id) => {
      // Retiré plutôt qu'invalidé : le recharger donnerait un 404.
      queryClient.removeQueries({ queryKey: vehicleKey(id) });
      invalidateDependents(queryClient);
    },
  });
}

/** Variables : { id, driverId, reason }. */
export function useAssignDriver() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, driverId, reason }) => vehicleService.assignDriver(id, { driver_id: Number(driverId), reason }),
    onSuccess: (_result, { id }) => invalidateDependents(queryClient, id),
  });
}

/** Variables : { id, reason }. */
export function useUnassignDriver() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }) => vehicleService.unassignDriver(id, { reason }),
    onSuccess: (_result, { id }) => invalidateDependents(queryClient, id),
  });
}

// Changements d'état : la fiche (et ses missions), les listes, les indicateurs et les chauffeurs
// (ils affichent le statut de leur véhicule).

/** Variables : { id, missionId, reason }. */
export function useEndMission() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, missionId, reason }) => vehicleService.endMission(id, { missionId, reason }),
    onSuccess: (_result, { id }) => invalidateDependents(queryClient, id),
  });
}

/** Variables : { id, reason }. */
export function useStartMaintenance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }) => vehicleService.startMaintenance(id, { reason }),
    onSuccess: (_result, { id }) => invalidateDependents(queryClient, id),
  });
}

/** Variables : { id, reason }. */
export function useEndMaintenance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }) => vehicleService.endMaintenance(id, { reason }),
    onSuccess: (_result, { id }) => invalidateDependents(queryClient, id),
  });
}

/**
 * Variables : { id, tractorId, reason }. La remorque est archivée : sa fiche est retirée du cache
 * (la recharger donnerait un 404), celle du tracteur est rafraîchie.
 */
export function useAttachToTractor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, tractorId, reason }) => vehicleService.attachToTractor(id, { tractorId: Number(tractorId), reason }),
    onSuccess: (_result, { id, tractorId }) => {
      queryClient.removeQueries({ queryKey: vehicleKey(id) });
      invalidateDependents(queryClient, tractorId);
    },
  });
}
