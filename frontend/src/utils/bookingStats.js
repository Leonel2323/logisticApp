// Mise à jour locale (optimiste) des stats d'un booking quand un conteneur est
// marqué traité. Mêmes règles que le backend (bookingStatsService / bookingModel) ;
// le serveur reste la référence : ses stats remplacent celles-ci au rafraîchissement.

function pct(enl, bk) {
  return bk ? Math.round((enl / bk) * 100) : 0;
}

function withOneMoreProcessed(row) {
  const qteEnl = row.qte_enl + 1;
  return { ...row, qte_enl: qteEnl, solde: row.qte_bk - qteEnl, pct: pct(qteEnl, row.qte_bk) };
}

/**
 * Stats après le traitement d'un conteneur du type donné. Renvoie l'objet
 * d'origine (inchangé) si ce type n'a plus de conteneur à traiter.
 */
export function applyProcessedContainer(stats, type) {
  const target = stats?.details.find((row) => row.type === type);
  if (!target || target.solde <= 0) return stats;

  const total = withOneMoreProcessed(stats.total);
  const done = total.solde === 0;

  return {
    ...stats,
    booking: { ...stats.booking, status: done ? 'cloture' : stats.booking.status },
    details: stats.details.map((row) => (row.type === type ? withOneMoreProcessed(row) : row)),
    total,
    alerts: {
      ...stats.alerts,
      is_late: !done && stats.alerts.is_late,
      is_almost_done: !done && total.pct >= 80,
    },
  };
}

/** Liste de conteneurs (cache React Query) avec ce conteneur marqué traité. */
export function markContainerProcessedInList(list, containerId) {
  if (!list?.containers) return list;
  return {
    ...list,
    containers: list.containers.map((container) =>
      container.id === containerId ? { ...container, is_processed: true } : container
    ),
  };
}
