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
import { bookingStatsKey } from './useBookings';

export function useContainers(filters = {}) {
  return useQuery({
    queryKey: ['containers', filters],
    queryFn: () => containerService.getContainers(filters),
    // Changement de page ou de filtre : la liste affichée reste en place.
    placeholderData: keepPreviousData,
  });
}

export function useContainer(id) {
  return useQuery({
    queryKey: ['container', id],
    queryFn: () => containerService.getContainerById(id),
    enabled: Boolean(id),
  });
}

export function useCreateContainer() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: (data) => containerService.createContainer(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['containers'] });
      queryClient.invalidateQueries({ queryKey: ['booking-stats'] });
      showToast('Conteneur créé avec succès.', 'success');
    },
    onError: (err) => {
      showToast(err.message || 'Impossible de créer le conteneur.', 'error');
    },
  });
}

export function useUpdateContainer() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: ({ id, data }) => containerService.updateContainer(id, data),
    onSuccess: (_result, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['containers'] });
      queryClient.invalidateQueries({ queryKey: ['booking-stats'] });
      queryClient.invalidateQueries({ queryKey: ['container', id] });
      showToast('Conteneur mis à jour avec succès.', 'success');
    },
    onError: (err) => {
      showToast(err.message || 'Impossible de mettre à jour le conteneur.', 'error');
    },
  });
}

export function useDeleteContainer() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: (id) => containerService.deleteContainer(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['containers'] });
      queryClient.invalidateQueries({ queryKey: ['booking-stats'] });
      showToast('Conteneur supprimé avec succès.', 'success');
    },
    onError: (err) => {
      showToast(err.message || 'Impossible de supprimer le conteneur.', 'error');
    },
  });
}

export function useMarkContainerProcessed() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  // Variables : { id, data } et, depuis le détail d'un booking, { bookingId, type }
  // pour mettre ses stats à jour immédiatement (sans attendre le serveur).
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
    onError: (err, _variables, context) => {
      context?.previousLists?.forEach(([key, list]) => queryClient.setQueryData(key, list));
      if (context?.previousStats) queryClient.setQueryData(context.statsKey, context.previousStats);
      showToast(err.message || 'Impossible de marquer le conteneur comme traité.', 'error');
    },
    // Succès ou échec : on resynchronise avec le serveur, qui reste la référence.
    onSettled: (_result, _error, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['containers'] });
      queryClient.invalidateQueries({ queryKey: ['booking-stats'] });
      queryClient.invalidateQueries({ queryKey: ['container', id] });
    },
  });
}

export function useContainerMovements(id) {
  return useQuery({
    queryKey: ['container', id, 'movements'],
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
      queryClient.invalidateQueries({ queryKey: ['containers'] });
      queryClient.invalidateQueries({ queryKey: ['booking-stats'] });
      queryClient.invalidateQueries({ queryKey: ['container', id] });
    },
  });
}
