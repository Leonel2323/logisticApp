// Temps de séjour d'un conteneur : durée entre son PREMIER mouvement IN (arrivée sur le parc) et son
// DERNIER mouvement OUT. Seuls les mouvements actifs comptent (une sortie annulée ne termine rien).
//   on_yard      dernier mouvement actif = IN (jamais sorti, ou revenu) : la durée court jusqu'à maintenant
//   provisional  sorti sans être traité : il peut revenir, la durée peut encore changer
//   final        traité : la durée est définitive
// `reconstructed` : une date vient de la migration (historique reconstitué, durée indicative).

const MINUTE = 60 * 1000;

const time = (value) => new Date(value).getTime();
const iso = (value) => (value instanceof Date ? value.toISOString() : value);

/**
 * @param {Array<{ movement_type: 'IN'|'OUT', movement_datetime: string|Date, cancelled_at?: string|null, seq?: number, id?: number, source?: string }>} movements
 * @param {{ now?: Date, processed?: boolean }} options
 * @returns {{ started_at: string, ended_at: string|null, minutes: number, state: 'on_yard'|'provisional'|'final', reconstructed: boolean }|null}
 */
function computeDwell(movements, { now = new Date(), processed = false } = {}) {
  // Ordre du cycle : le rang (seq), dont la base garantit l'alternance IN / OUT ; la date ne départage
  // qu'à défaut de rang. Une date mal saisie ne réordonne donc jamais l'historique.
  const rank = (movement) => movement.seq ?? movement.id ?? 0;
  const active = (movements ?? [])
    .filter((movement) => !movement.cancelled_at)
    .sort((a, b) => rank(a) - rank(b) || time(a.movement_datetime) - time(b.movement_datetime));
  const firstIn = active.find((movement) => movement.movement_type === 'IN');
  if (!firstIn) return null;

  const last = active[active.length - 1];
  const onYard = last.movement_type === 'IN';
  const lastOut = onYard ? null : last;
  const end = lastOut ? time(lastOut.movement_datetime) : now.getTime();

  return {
    started_at: iso(firstIn.movement_datetime),
    ended_at: lastOut ? iso(lastOut.movement_datetime) : null,
    minutes: Math.max(0, Math.floor((end - time(firstIn.movement_datetime)) / MINUTE)),
    state: onYard ? 'on_yard' : processed ? 'final' : 'provisional',
    reconstructed: active.some((movement) => movement.source === 'migration'),
  };
}

module.exports = { computeDwell };
