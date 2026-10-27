// Historique d'un conteneur, comme le serveur (services/containerHistoryService.js).
// Nature des mouvements : le premier IN actif (dans l'ordre du cycle) est l'arrivée, les IN suivants sont
// des retours sur le parc (entrées validées), chaque OUT est une sortie.

import { formatDateTime } from './date';

const time = (value) => new Date(value).getTime();

/** @returns {Map<number, 'arrival'|'return'|'exit'>} nature de chaque mouvement, par id */
export function movementKinds(movements) {
  const list = movements ?? [];
  const chronological = [...list].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0) || time(a.movement_datetime) - time(b.movement_datetime) || a.id - b.id);
  const arrival = chronological.find((movement) => movement.movement_type === 'IN' && !movement.cancelled_at);
  return new Map(list.map((movement) => [movement.id, movement.movement_type === 'OUT' ? 'exit' : movement === arrival ? 'arrival' : 'return']));
}

/**
 * Légende du temps de séjour (premier IN → dernier OUT) : en cours, provisoire ou définitif, avec ses dates.
 * `t` : traduction du namespace « history ».
 */
export function dwellCaption(dwell, t) {
  if (!dwell) return t('dwell.none');
  if (dwell.state === 'on_yard') return t('dwell.on_yard', { date: formatDateTime(dwell.started_at) });
  if (dwell.state === 'provisional') return t('dwell.provisional', { date: formatDateTime(dwell.ended_at) });
  return t('dwell.final', { from: formatDateTime(dwell.started_at), to: formatDateTime(dwell.ended_at) });
}
