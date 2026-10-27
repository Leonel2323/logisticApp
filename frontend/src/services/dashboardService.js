import api from './api';
import { unwrapResponse } from './apiUtils';

// Pilotage opérationnel (GET /dashboard/operations…). Les KPI sont calculés par le serveur ;
// `fresh` demande un recalcul malgré son cache de 5 minutes (refresh=1).
const refresh = (fresh) => (fresh ? { refresh: 1 } : {});

/** Indicateurs, séries et classements de la période { date_from, date_to }. */
export function getDashboardOverview({ date_from, date_to }, { fresh = false } = {}) {
  return unwrapResponse(api.get('/dashboard/operations', { params: { date_from, date_to, ...refresh(fresh) } }));
}

/** Alertes du moment, la plus urgente d'abord. */
export function getDashboardAlerts({ fresh = false } = {}) {
  return unwrapResponse(api.get('/dashboard/operations/alerts', { params: refresh(fresh) }));
}

/** Derniers mouvements et derniers bookings enregistrés. */
export function getDashboardActivity({ fresh = false } = {}) {
  return unwrapResponse(api.get('/dashboard/operations/activity', { params: refresh(fresh) }));
}
