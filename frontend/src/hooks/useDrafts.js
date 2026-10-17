import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import * as draftService from '../services/draftService';
import { retryUnlessNotFound } from './queryRetry';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { DRAFT_PARAM, DRAFT_RESOURCES, draftLabel, mergeDraft } from '../utils/drafts';
import { readId } from '../utils/listParams';

// Clés : la liste d'un formulaire, et chaque brouillon (id en texte).
const DRAFTS = ['drafts'];
export const draftsKey = (resource) => ['drafts', resource];
export const draftKey = (id) => ['draft', String(id)];

/** Brouillons du compte pour un formulaire, les plus récents d'abord (sans leur saisie). */
export function useDrafts(resource, { enabled = true } = {}) {
  return useQuery({ queryKey: draftsKey(resource), queryFn: () => draftService.getDrafts(resource), enabled });
}

// Permission de création exigée par le serveur pour chaque formulaire (constants/drafts.js).
const CREATE_PERMISSION = {
  bookings: 'bookings:create',
  containers: 'containers:create',
  clients: 'clients:create',
  vehicles: 'vehicles:create',
  drivers: 'drivers:create',
  fuel: 'fuel:create',
};

/** Brouillons du compte pour un formulaire qu'il peut utiliser ; [] sinon (aucun appel). */
export function useOwnDrafts(resource) {
  const { can } = useAuth();
  const allowed = can(CREATE_PERMISSION[resource]);
  const { data } = useDrafts(resource, { enabled: allowed });
  return allowed ? data ?? [] : [];
}

export function useDraft(id) {
  return useQuery({
    queryKey: draftKey(id),
    queryFn: () => draftService.getDraft(id),
    enabled: Boolean(id),
    retry: retryUnlessNotFound,
    // Toujours la dernière version enregistrée (un autre appareil a pu la modifier).
    staleTime: 0,
  });
}

export function useSaveDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }) => (id ? draftService.updateDraft(id, data) : draftService.createDraft(data)),
    onSuccess: (draft) => {
      queryClient.invalidateQueries({ queryKey: DRAFTS });
      queryClient.setQueryData(draftKey(draft.id), draft);
    },
  });
}

export function useDeleteDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => draftService.deleteDraft(id),
    onSuccess: (_result, id) => {
      queryClient.removeQueries({ queryKey: draftKey(id) });
      queryClient.invalidateQueries({ queryKey: DRAFTS });
    },
  });
}

/**
 * Brouillon d'une page de création : reprend celui de l'URL (?brouillon=<id>) et fournit au
 * formulaire (`draft` de useEntityForm) de quoi l'enregistrer, le mettre à jour et l'effacer
 * une fois la fiche créée.
 *
 * @param {keyof typeof DRAFT_RESOURCES} resource
 * @param {Object} defaults - Valeurs d'un formulaire vierge.
 * @returns {{ status: 'ready'|'loading'|'missing', values: Object, config: Object, resumedId: number|null }}
 */
export function useFormDraft(resource, defaults) {
  const [searchParams] = useSearchParams();
  const requestedId = readId(searchParams.get(DRAFT_PARAM));
  const query = useDraft(requestedId);
  const saveDraft = useSaveDraft();
  const deleteDraft = useDeleteDraft();
  const { showToast } = useToast();

  const draft = query.data && query.data.resource === resource ? query.data : null;
  const notFound = Boolean(requestedId) && (query.error?.status === 404 || query.error?.status === 403 || (query.data && !draft));
  let status = 'ready';
  if (requestedId && query.isLoading) status = 'loading';
  else if (notFound) status = 'missing';

  // Lues une seule fois par le formulaire, à son affichage (react-hook-form) : un rendu suivant
  // (date du jour…) ne réécrit jamais la saisie.
  const values = draft ? mergeDraft(defaults, draft.data) : defaults;
  const nouns = DRAFT_RESOURCES[resource];

  const config = {
    resource,
    missing: status === 'missing',
    id: draft?.id ?? null,
    savedAt: draft?.updated_at ?? null,
    label: (formValues) => draftLabel(resource, formValues),
    save: (id, payload) => saveDraft.mutateAsync({ id, resource: id ? undefined : resource, ...payload }),
    discard: (id) => deleteDraft.mutateAsync(id),
    onSaved: (saved, { leaving }) => {
      if (leaving) showToast(`Brouillon « ${saved.label} » enregistré : reprenez-le depuis « ${nouns.newTitle} ».`);
    },
  };

  return { status, values, config, resumedId: draft?.id ?? null };
}
