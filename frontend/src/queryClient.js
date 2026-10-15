import { MutationCache, QueryClient } from '@tanstack/react-query';

// Les notifications sont calculées à partir des données métier : après toute écriture réussie
// (permis renouvelé, conteneur traité, plein supprimé…), elles sont recalculées aussitôt plutôt
// qu'au prochain rafraîchissement (5 minutes). Les écritures de l'état de lecture lui-même
// (meta.notifications) tiennent déjà le cache à jour.
export const NOTIFICATIONS_KEY = ['notifications'];

export function createQueryClient() {
  const queryClient = new QueryClient({
    mutationCache: new MutationCache({
      onSuccess: (_data, _variables, _context, mutation) => {
        if (mutation.options.meta?.notifications) return;
        queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
      },
    }),
  });
  return queryClient;
}
