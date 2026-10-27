import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as exitDocumentService from '../services/exitDocumentService';
import { exitDocumentsKey } from './useContainers';
import { useDebouncedValue } from './useDebouncedValue';
import { useToast } from '../context/ToastContext';
import i18n from '../i18n';

/** Bons de sortie d'un conteneur, le plus récent d'abord. */
export function useExitDocuments(containerId, { enabled = true } = {}) {
  return useQuery({
    queryKey: exitDocumentsKey(containerId),
    queryFn: () => exitDocumentService.getExitDocuments(containerId),
    enabled: enabled && Boolean(containerId),
  });
}

// Liens de partage d'un bon : rangés sous ses bons pour que l'invalidation d'un conteneur les couvre.
export const shareLinksKey = (documentId) => ['exit-document', String(documentId), 'links'];

export function useShareLinks(documentId, { enabled = true } = {}) {
  return useQuery({
    queryKey: shareLinksKey(documentId),
    queryFn: () => exitDocumentService.getShareLinks(documentId),
    enabled: enabled && Boolean(documentId),
  });
}

/** Crée un lien : le jeton est dans le résultat, une seule fois. */
export function useCreateShareLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, data }) => exitDocumentService.createShareLink(documentId, data),
    onSuccess: (_result, { documentId }) => queryClient.invalidateQueries({ queryKey: shareLinksKey(documentId) }),
  });
}

export function useRevokeShareLink() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  return useMutation({
    mutationFn: ({ documentId, linkId }) => exitDocumentService.revokeShareLink(documentId, linkId),
    onSuccess: () => showToast(i18n.t('exits:toasts.linkRevoked'), 'success'),
    onSettled: (_result, _error, { documentId }) => queryClient.invalidateQueries({ queryKey: shareLinksKey(documentId) }),
  });
}

const SUGGESTIONS = 8;

/**
 * Lieux de destination déjà utilisés, recherche côté serveur (Combobox). Les valeurs viennent des bons
 * émis : une saisie libre devient une suggestion pour la fois suivante.
 */
export function useDestinationSuggestions({ enabled = true } = {}) {
  const [query, setQuery] = useState('');
  const search = useDebouncedValue(query.trim(), 250);
  const { data, isFetching } = useQuery({
    queryKey: ['exit-destinations', search],
    queryFn: () => exitDocumentService.getDestinationSuggestions(search),
    enabled,
    staleTime: 30_000,
  });
  return {
    options: (data ?? []).slice(0, SUGGESTIONS).map((name) => ({ value: name, label: name })),
    loading: isFetching || query.trim() !== search,
    onSearch: setQuery,
  };
}
