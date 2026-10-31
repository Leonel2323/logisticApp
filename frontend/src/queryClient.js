import { MutationCache, QueryClient } from '@tanstack/react-query';
import { dashboardFreshness } from './utils/dashboard';

// Les notifications sont calculées à partir des données métier : après toute écriture réussie
// (permis renouvelé, conteneur traité, plein supprimé…), elles sont recalculées aussitôt plutôt
// qu'au prochain rafraîchissement (5 minutes). Les écritures de l'état de lecture lui-même
// (meta.notifications) tiennent déjà le cache à jour.
export const NOTIFICATIONS_KEY = ['notifications'];
// Le tableau de bord suit la même règle ; sa prochaine lecture demande en plus un recalcul au
// serveur (cache de 5 minutes), sans quoi il afficherait l'état d'avant l'écriture.
export const DASHBOARD_KEY = ['dashboard'];

export function createQueryClient() {
  const queryClient = new QueryClient({
    // Une page déjà vue s'affiche aussitôt depuis le cache (30 s) au lieu de rechargement systématique ; les écritures
    // invalident ce qu'elles touchent, et chaque requête peut fixer sa propre fraîcheur.
    defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
    mutationCache: new MutationCache({
      onSuccess: (_data, _variables, _context, mutation) => {
        // État de lecture des notifications (déjà à jour) ou action sans écriture métier (export).
        if (mutation.options.meta?.notifications || mutation.options.meta?.readOnly) return;
        dashboardFreshness.noteWrite();
        queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
        queryClient.invalidateQueries({ queryKey: DASHBOARD_KEY });
      },
    }),
  });
  return queryClient;
}
