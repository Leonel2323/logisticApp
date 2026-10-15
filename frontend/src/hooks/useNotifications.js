import { useCallback, useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as notificationService from '../services/notificationService';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { NOTIFICATIONS_KEY } from '../queryClient';
import { clearLegacyReadIds, legacyReadIds } from '../utils/notificationReads';

export { NOTIFICATIONS_KEY };

// Alertes recalculées par le serveur : toutes les 5 minutes, au retour sur l'onglet, et après
// chaque écriture de l'application (queryClient).
const REFRESH_MS = 5 * 60 * 1000;
const WRITE_KEY = ['notifications', 'lecture'];
const SAVE_FAILED = 'L’état des notifications n’a pas pu être enregistré. Réessayez dans un instant.';

/** Nouvel état après lecture de `ids` (null : toutes), compteur recalculé. Une lecture est définitive. */
function withReadState(data, ids) {
  if (!data) return data;
  const targets = ids === null ? null : new Set(ids);
  const now = new Date().toISOString();
  const notifications = data.notifications.map((item) =>
    targets === null || targets.has(item.id) ? { ...item, read: true, read_at: item.read_at ?? now } : item
  );
  return { ...data, notifications, unread_count: notifications.filter((item) => !item.read).length };
}

/**
 * Notifications du compte connecté et leur état de lecture, gardé en base (le même sur tous les
 * appareils). Les changements s'affichent aussitôt (mise à jour optimiste), sont annulés avec un
 * message si le serveur les refuse. Partagé par le badge du menu et la page.
 */
export function useNotifications() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const query = useQuery({
    queryKey: NOTIFICATIONS_KEY,
    queryFn: notificationService.getNotifications,
    enabled: userId != null,
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });

  // Numéro du dernier changement d'état lancé (voir onSuccess / onError).
  const latestWrite = useRef(0);
  const mutation = useMutation({
    mutationKey: WRITE_KEY,
    meta: { notifications: true },
    mutationFn: ({ action, ids }) => {
      if (action === 'all') return notificationService.markAllNotificationsRead();
      return notificationService.markNotificationsRead(ids);
    },
    onMutate: async ({ action, ids }) => {
      await queryClient.cancelQueries({ queryKey: NOTIFICATIONS_KEY, exact: true });
      const previous = queryClient.getQueryData(NOTIFICATIONS_KEY);
      queryClient.setQueryData(NOTIFICATIONS_KEY, (data) => withReadState(data, action === 'all' ? null : ids));
      latestWrite.current += 1;
      return { previous, sequence: latestWrite.current };
    },
    onError: (err, { silent }, context) => {
      if (context?.sequence === latestWrite.current) {
        // Dernier changement en date : on revient exactement à l'état d'avant.
        queryClient.setQueryData(NOTIFICATIONS_KEY, context.previous);
      } else {
        // Un changement plus récent est affiché : revenir en arrière l'effacerait ; on relit
        // plutôt l'état réel du serveur.
        queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY, exact: true });
      }
      // Panne du serveur : on dit ce qui s'est passé plutôt que son message générique ; les
      // messages précis (réseau, identifiant refusé) sont gardés.
      if (!silent) showToast(err?.status >= 500 || !err?.message ? SAVE_FAILED : err.message, 'error');
    },
    onSuccess: (data, _variables, context) => {
      // Clics rapprochés : seule la réponse au dernier changement fait foi ; une réponse plus
      // ancienne, arrivée en retard, n'écrase jamais un changement affiché depuis.
      if (context?.sequence === latestWrite.current) queryClient.setQueryData(NOTIFICATIONS_KEY, data);
    },
  });
  const { mutate } = mutation;

  // Reprise, une fois, des lectures gardées par le navigateur à l'étape 1 : rien de ce qui avait
  // été lu ne redevient non lu. Effacées une fois enregistrées par le serveur.
  const takenOver = useRef(false);
  const data = query.data;
  useEffect(() => {
    if (!data || userId == null || takenOver.current) return;
    takenOver.current = true;
    const visible = new Set(data.notifications.map((item) => item.id));
    const ids = legacyReadIds(userId).filter((id) => visible.has(id));
    if (ids.length === 0) {
      clearLegacyReadIds(userId);
      return;
    }
    mutate({ action: 'read', ids: ids.slice(0, 100), silent: true }, { onSuccess: () => clearLegacyReadIds(userId) });
  }, [data, userId, mutate]);

  const notifications = data?.notifications ?? [];

  return {
    notifications,
    unreadCount: data?.unread_count ?? notifications.filter((item) => !item.read).length,
    incomplete: Boolean(data?.incomplete),
    generatedAt: data?.generated_at ?? null,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    isSaving: mutation.isPending,
    markRead: useCallback((ids) => mutate({ action: 'read', ids: [ids].flat() }), [mutate]),
    markAllRead: useCallback(() => mutate({ action: 'all' }), [mutate]),
  };
}
