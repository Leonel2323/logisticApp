import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as clientService from '../services/clientService';
import { retryUnlessNotFound } from './queryRetry';
import { BILLING_FILES_KEY, INVOICES_KEY } from './useBilling';

// Toutes les listes de clients (pages filtrées et listes déroulantes) vivent
// sous la clé ['clients'] : une seule invalidation les rafraîchit toutes.

// Clé du détail : l'id arrive en texte depuis l'URL ("7") et en nombre depuis
// l'API (7). Normalisé, sinon une mutation ne retrouve pas le détail en cache.
export const clientKey = (id) => ['client', String(id)];
// Cartes de la liste (clients par type).
export const CLIENT_LIST_STATS_KEY = ['client-list-stats'];

/** Page filtrée : { clients, pagination }. La page affichée reste visible pendant le chargement de la suivante. */
export function useClients(filters = {}) {
  return useQuery({
    queryKey: ['clients', filters],
    queryFn: () => clientService.getClients(filters),
    placeholderData: keepPreviousData,
  });
}

export function useClientListStats() {
  return useQuery({ queryKey: CLIENT_LIST_STATS_KEY, queryFn: clientService.getClientListStats });
}

/** Tableau des clients pour les listes déroulantes. */
export function useClientOptions() {
  return useQuery({
    queryKey: ['clients', 'options'],
    queryFn: () => clientService.getClientOptions(),
    staleTime: 5 * 60 * 1000,
  });
}

export function useClient(id) {
  return useQuery({
    queryKey: clientKey(id),
    queryFn: () => clientService.getClientById(id),
    enabled: Boolean(id),
    retry: retryUnlessNotFound,
  });
}

export function useCreateClient() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data) => clientService.createClient(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: CLIENT_LIST_STATS_KEY });
    },
  });
}

export function useUpdateClient() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }) => clientService.updateClient(id, data),
    onSuccess: (_result, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: CLIENT_LIST_STATS_KEY });
      queryClient.invalidateQueries({ queryKey: clientKey(id) });
      // Dossiers, aperçu d'émission et factures affichent le client (nom, identité légale).
      queryClient.invalidateQueries({ queryKey: BILLING_FILES_KEY });
      queryClient.invalidateQueries({ queryKey: INVOICES_KEY });
    },
  });
}

export function useDeleteClient() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id) => clientService.deleteClient(id),
    onSuccess: (_result, id) => {
      // Retiré plutôt qu'invalidé : le recharger donnerait un 404.
      queryClient.removeQueries({ queryKey: clientKey(id) });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: CLIENT_LIST_STATS_KEY });
    },
  });
}
