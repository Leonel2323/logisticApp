import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as driverService from '../services/driverService';
import { retryUnlessNotFound } from './queryRetry';

// Clé du détail : l'id arrive en texte depuis l'URL ("4") et en nombre depuis l'API (4).
// Normalisé, sinon une mutation ne retrouve pas le détail en cache. Ses missions sont
// rangées dessous : invalider la fiche rafraîchit aussi son historique.
export const driverKey = (id) => ['driver', String(id)];
export const DRIVER_STATS_KEY = ['driver-stats'];
// Toutes les listes de chauffeurs partagent ce préfixe : la liste complète des sélecteurs
// (['drivers']) et les pages filtrées (['drivers', 'page', filtres]) s'invalident ensemble.
export const DRIVERS_KEY = ['drivers'];

// Ce qui dépend d'un chauffeur : ses listes et indicateurs, mais aussi les véhicules (le
// chauffeur y est nommé, et l'affectation s'y reflète). Clés écrites en toutes lettres : le
// module des véhicules importe déjà celui-ci.
const DRIVER_DEPENDENTS = [DRIVERS_KEY, DRIVER_STATS_KEY, ['vehicles'], ['vehicle-stats'], ['vehicle']];

function invalidateDependents(queryClient, id) {
  DRIVER_DEPENDENTS.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
  if (id !== undefined) queryClient.invalidateQueries({ queryKey: driverKey(id) });
}

/** « Jean Mbarga » */
export const driverName = (driver) => [driver?.first_name, driver?.last_name].filter(Boolean).join(' ');

/**
 * Tous les chauffeurs avec leur véhicule actuel. La flotte en compte quelques dizaines :
 * une seule requête, la recherche se fait dans la liste (Combobox).
 */
export function useDrivers({ enabled = true } = {}) {
  return useQuery({
    queryKey: DRIVERS_KEY,
    queryFn: driverService.getDrivers,
    enabled,
    // Une affectation la rafraîchit ; sinon, inutile de la recharger à chaque ouverture.
    staleTime: 30_000,
  });
}

/** Une page de chauffeurs filtrée : { drivers, pagination }. */
export function useDriversPage(filters = {}) {
  return useQuery({
    queryKey: [...DRIVERS_KEY, 'page', filters],
    queryFn: () => driverService.getDriversPage(filters),
    // Changement de page ou de filtre : la liste affichée reste en place.
    placeholderData: keepPreviousData,
  });
}

export function useDriverStats() {
  return useQuery({ queryKey: DRIVER_STATS_KEY, queryFn: driverService.getDriverStats });
}

export function useDriver(id) {
  return useQuery({
    queryKey: driverKey(id),
    queryFn: () => driverService.getDriverById(id),
    enabled: Boolean(id),
    retry: retryUnlessNotFound,
  });
}

export function useDriverMissions(id, params = {}) {
  return useQuery({
    queryKey: [...driverKey(id), 'missions', params],
    queryFn: () => driverService.getDriverMissions(id, params),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
    retry: retryUnlessNotFound,
  });
}

// Écritures : comme pour les véhicules, le hook tient le cache à jour et l'écran choisit son
// message (toast de succès, erreur sous le bon champ ou dans la fenêtre), pour qu'une erreur
// ne s'affiche jamais deux fois.

export function useCreateDriver() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data) => driverService.createDriver(data),
    onSuccess: () => invalidateDependents(queryClient),
  });
}

export function useUpdateDriver() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => driverService.updateDriver(id, data),
    onSuccess: (_result, { id }) => {
      invalidateDependents(queryClient, id);
      // Les fiches conteneurs nomment le chauffeur de chaque mouvement.
      queryClient.invalidateQueries({ queryKey: ['container'] });
    },
  });
}

export function useDeleteDriver() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => driverService.deleteDriver(id),
    onSuccess: (_result, id) => {
      // Retiré plutôt qu'invalidé : le recharger donnerait un 404.
      queryClient.removeQueries({ queryKey: driverKey(id) });
      invalidateDependents(queryClient);
    },
  });
}

/** Variables : { id, vehicleId, reason }. */
export function useAssignVehicle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, vehicleId, reason }) => driverService.assignVehicle(id, { vehicle_id: Number(vehicleId), reason }),
    onSuccess: (_result, { id }) => invalidateDependents(queryClient, id),
  });
}

/** Variables : { id, reason }. */
export function useUnassignVehicle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }) => driverService.unassignVehicle(id, { reason }),
    onSuccess: (_result, { id }) => invalidateDependents(queryClient, id),
  });
}

/**
 * Mise hors service. Variables : { id, data: { reason, note?, until?, release_vehicle? } }. Le chauffeur
 * quitte les sélecteurs et, s'il est retiré de son véhicule, les fiches véhicule changent aussi.
 */
export function useDeactivateDriver() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => driverService.deactivateDriver(id, data),
    onSuccess: (_result, { id }) => invalidateDependents(queryClient, id),
  });
}

/** Remise en service. Variables : { id }. */
export function useReactivateDriver() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id }) => driverService.reactivateDriver(id),
    onSuccess: (_result, { id }) => invalidateDependents(queryClient, id),
  });
}
