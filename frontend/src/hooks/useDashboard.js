import { useCallback, useRef, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import * as dashboardService from '../services/dashboardService';
import { DASHBOARD_KEY } from '../queryClient';
import { dashboardFreshness } from '../utils/dashboard';
export { DASHBOARD_KEY };

// Le serveur garde ses calculs 5 minutes : l'écran relit au même rythme, au retour sur l'onglet et
// après chaque écriture de l'application (queryClient). Une relecture qui suit une écriture ou un
// clic sur « Actualiser » demande un recalcul (refresh=1).
const REFRESH_MS = 5 * 60 * 1000;
// Une erreur 4xx (droits, période refusée) ne se corrige pas en réessayant.
const retry = (failureCount, error) => !(error?.status >= 400 && error?.status < 500) && failureCount < 2;
const OPTIONS = { refetchInterval: REFRESH_MS, refetchOnWindowFocus: true, staleTime: 60_000, retry };

/**
 * Les trois lectures du tableau de bord, indépendantes : l'échec de l'une n'empêche pas les autres
 * de s'afficher. `refresh()` relit les trois en demandant un recalcul.
 * @param {{ date_from: string, date_to: string }} period
 */
export function useDashboard(period) {
  const queryClient = useQueryClient();
  // Clic sur « Actualiser » : les trois prochaines lectures demandent un recalcul.
  const forced = useRef(new Set());
  const [refreshing, setRefreshing] = useState(false);

  const fresh = (key) => {
    const force = forced.current.delete(key);
    return dashboardFreshness.take(key, { force });
  };

  const overviewQuery = ({ date_from: from, date_to: to }) => ({
    queryKey: [...DASHBOARD_KEY, 'overview', from, to],
    queryFn: () => dashboardService.getDashboardOverview({ date_from: from, date_to: to }, { fresh: fresh('overview') }),
  });
  const overview = useQuery({ ...overviewQuery(period), placeholderData: keepPreviousData, ...OPTIONS });

  // Période survolée : lue d'avance (une fois, tant qu'elle est fraîche), le clic l'affiche aussitôt.
  const prefetch = (next) => {
    const { queryKey, queryFn } = overviewQuery(next);
    queryClient.prefetchQuery({ queryKey, queryFn, staleTime: OPTIONS.staleTime, retry: false });
  };
  const alerts = useQuery({
    queryKey: [...DASHBOARD_KEY, 'alerts'],
    queryFn: () => dashboardService.getDashboardAlerts({ fresh: fresh('alerts') }),
    ...OPTIONS,
  });
  const activity = useQuery({
    queryKey: [...DASHBOARD_KEY, 'activity'],
    queryFn: () => dashboardService.getDashboardActivity({ fresh: fresh('activity') }),
    ...OPTIONS,
  });

  const refresh = useCallback(async () => {
    forced.current = new Set(['overview', 'alerts', 'activity']);
    setRefreshing(true);
    try {
      await queryClient.refetchQueries({ queryKey: DASHBOARD_KEY, type: 'active' });
    } finally {
      setRefreshing(false);
    }
  }, [queryClient]);

  return { overview, alerts, activity, refresh, refreshing, prefetch };
}
