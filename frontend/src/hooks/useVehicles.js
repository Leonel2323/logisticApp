import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as vehicleService from '../services/vehicleService';
import { DRIVERS_KEY } from './useDrivers';
import { retryUnlessNotFound } from './queryRetry';

// Clé du détail : l'id arrive en texte depuis l'URL ("7") et en nombre depuis l'API (7).
// Normalisé, sinon une mutation ne retrouve pas le détail en cache. Ses missions sont
// rangées dessous : invalider la fiche rafraîchit aussi son historique.
export const vehicleKey = (id) => ['vehicle', String(id)];
export const VEHICLE_STATS_KEY = ['vehicle-stats'];

// Ce qui dépend d'un véhicule : les listes (toutes pages et filtres), les indicateurs et
// la liste des chauffeurs (chacun y porte son véhicule actuel, utile à l'affectation).
const VEHICLE_DEPENDENTS = [['vehicles'], VEHICLE_STATS_KEY, DRIVERS_KEY];

function invalidateDependents(queryClient, id) {
  VEHICLE_DEPENDENTS.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
  if (id !== undefined) queryClient.invalidateQueries({ queryKey: vehicleKey(id) });
}

export function useVehicles(filters = {}) {
  return useQuery({
    queryKey: ['vehicles', filters],
    queryFn: () => vehicleService.getVehicles(filters),
    // Changement de page ou de filtre : la liste affichée reste en place.
    placeholderData: keepPreviousData,
  });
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
