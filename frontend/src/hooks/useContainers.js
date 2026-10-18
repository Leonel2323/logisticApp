import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as containerService from '../services/containerService';
import { useToast } from '../context/ToastContext';
import {
  applyProcessedContainer,
  markContainerProcessedInList,
  markContainerUnprocessedInList,
  revertProcessedContainer,
} from '../utils/bookingStats';
import { todayInDouala } from '../utils/date';
import { BOOKING_LIST_STATS_KEY, bookingStatsKey } from './useBookings';
import { retryUnlessNotFound } from './queryRetry';

// Clé du détail : l'id arrive en texte depuis l'URL ("7") et en nombre depuis
// l'API (7). Normalisé, sinon une mutation ne retrouve pas le détail en cache.
export const containerKey = (id) => ['container', String(id)];

// Cartes de la liste (conteneurs par état, à traiter).
export const CONTAINER_LIST_STATS_KEY = ['container-list-stats'];

// Ce qui dépend d'un conteneur : les listes de conteneurs, les stats et les fiches de
// booking (statut calculé, liste de ses conteneurs), la liste des bookings (statut),
// les fiches clients (statut de leurs bookings) et les cartes des listes Bookings et
// Conteneurs. Préfixes : chaque clé couvre toutes les pages et tous les ids.
const CONTAINER_DEPENDENTS = [['containers'], ['booking-stats'], ['booking'], ['bookings'], ['client'], BOOKING_LIST_STATS_KEY, CONTAINER_LIST_STATS_KEY];

function invalidateDependents(queryClient) {
  CONTAINER_DEPENDENTS.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
}

// Un traitement avec véhicule ouvre sa mission (véhicule « en mission ») ; son annulation la
// libère : véhicules (listes, indicateurs, fiches et missions) et chauffeurs à rafraîchir.
const VEHICLE_DEPENDENTS = [['vehicles'], ['vehicle-stats'], ['vehicle'], ['drivers'], ['driver']];

function invalidateVehicles(queryClient) {
  VEHICLE_DEPENDENTS.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
}

export function useContainers(filters = {}) {
  return useQuery({
    queryKey: ['containers', filters],
    queryFn: () => containerService.getContainers(filters),
    // Changement de page ou de filtre : la liste affichée reste en place.
    placeholderData: keepPreviousData,
  });
}

export function useContainerListStats() {
  return useQuery({ queryKey: CONTAINER_LIST_STATS_KEY, queryFn: containerService.getContainerListStats });
}

export function useContainer(id) {
  return useQuery({
    queryKey: containerKey(id),
    queryFn: () => containerService.getContainerById(id),
    enabled: Boolean(id),
    retry: retryUnlessNotFound,
  });
}

// Création, modification, suppression : comme pour les clients et les bookings, le hook
// tient le cache à jour et la page choisit son message (toast de succès, erreur sous le
// bon champ), pour qu'une erreur ne s'affiche jamais deux fois.

export function useCreateContainer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data) => containerService.createContainer(data),
    onSuccess: () => invalidateDependents(queryClient),
  });
}

export function useUpdateContainer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }) => containerService.updateContainer(id, data),
    onSuccess: (_result, { id }) => {
      invalidateDependents(queryClient);
      queryClient.invalidateQueries({ queryKey: containerKey(id) });
    },
  });
}

export function useDeleteContainer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id) => containerService.deleteContainer(id),
    onSuccess: (_result, id) => {
      // Retiré plutôt qu'invalidé : le recharger donnerait un 404.
      queryClient.removeQueries({ queryKey: containerKey(id) });
      invalidateDependents(queryClient);
    },
  });
}

export function useMarkContainerProcessed() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  // Variables : { id, data } et, depuis le détail d'un booking, { bookingId, type }
  // pour mettre ses stats à jour immédiatement (sans attendre le serveur). `inlineError` :
  // l'écran affiche lui-même le refus (fenêtre de traitement), sans notification en double.
  return useMutation({
    mutationFn: ({ id, data }) => containerService.markContainerProcessed(id, data),
    onMutate: async ({ id, bookingId, type }) => {
      const statsKey = bookingStatsKey(bookingId);
      await queryClient.cancelQueries({ queryKey: ['containers'] });
      if (bookingId) await queryClient.cancelQueries({ queryKey: statsKey });

      // Instantané pour revenir en arrière si le serveur refuse.
      const previousLists = queryClient.getQueriesData({ queryKey: ['containers'] });
      const previousStats = bookingId ? queryClient.getQueryData(statsKey) : undefined;

      queryClient.setQueriesData({ queryKey: ['containers'] }, (list) => markContainerProcessedInList(list, id));
      if (previousStats) queryClient.setQueryData(statsKey, applyProcessedContainer(previousStats, type));

      return { previousLists, previousStats, statsKey };
    },
    onSuccess: () => {
      showToast('Conteneur marqué comme traité.', 'success');
    },
    onError: (err, { inlineError }, context) => {
      context?.previousLists?.forEach(([key, list]) => queryClient.setQueryData(key, list));
      if (context?.previousStats) queryClient.setQueryData(context.statsKey, context.previousStats);
      if (!inlineError) showToast(err.message || 'Impossible de marquer le conteneur comme traité.', 'error');
    },
    // Succès ou échec : on resynchronise avec le serveur, qui reste la référence.
    onSettled: (_result, _error, { id, data }) => {
      invalidateDependents(queryClient);
      queryClient.invalidateQueries({ queryKey: containerKey(id) });
      if (data?.vehicle_id) invalidateVehicles(queryClient);
    },
  });
}

export function useContainerMovements(id) {
  return useQuery({
    queryKey: [...containerKey(id), 'movements'],
    queryFn: () => containerService.getContainerMovements(id),
    enabled: Boolean(id),
  });
}

/**
 * Annule le traitement d'un conteneur (admin, supervisor), avec un motif obligatoire.
 * Pas d'affichage anticipé : le serveur peut refuser (booking supprimé…), la boîte de
 * dialogue affiche alors la raison. À la réponse, les stats et la liste sont mises à jour
 * tout de suite, puis resynchronisées avec le serveur.
 * Variables : { id, reason } et, depuis le détail d'un booking, { bookingId, type }.
 */
export function useCancelContainerProcessing() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: ({ id, reason }) => containerService.cancelContainerProcessing(id, reason),
    onSuccess: (_result, { id, bookingId, type }) => {
      queryClient.setQueriesData({ queryKey: ['containers'] }, (list) => markContainerUnprocessedInList(list, id));
      if (bookingId) {
        const statsKey = bookingStatsKey(bookingId);
        const stats = queryClient.getQueryData(statsKey);
        if (stats) queryClient.setQueryData(statsKey, revertProcessedContainer(stats, type, todayInDouala()));
      }
      showToast('Traitement annulé : le conteneur est de nouveau à traiter.', 'success');
      invalidateDependents(queryClient);
      queryClient.invalidateQueries({ queryKey: containerKey(id) });
      // La mission née du traitement est annulée (et son véhicule libéré s'il était en route).
      invalidateVehicles(queryClient);
    },
  });
}
