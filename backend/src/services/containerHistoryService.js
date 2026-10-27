const containerModel = require('../models/containerModel');
const movementModel = require('../models/containerMovementModel');
const exitDocuments = require('../models/exitDocumentModel');

// Historique d'un conteneur, en lecture seule : le rapport d'un mouvement (action « Voir ») et l'historique
// complet (PDF). Tout est relu à la demande : rien n'est stocké, rien ne se périme.
//
// Nature d'un mouvement : « arrival » (premier IN, créé avec le conteneur), « return » (IN suivant : retour
// sur le parc) ou « exit » (OUT). Durées : « yard » (sur le parc, d'une entrée à la sortie suivante) ou
// « outside » (hors du parc, d'une sortie au retour suivant). Seuls les mouvements actifs comptent.

const MINUTE = 60 * 1000;
const time = (value) => new Date(value).getTime();
const iso = (value) => (value instanceof Date ? value.toISOString() : value);
const minutesBetween = (from, to) => Math.max(0, Math.floor((time(to) - time(from)) / MINUTE));

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

/** Mouvements du plus ancien au plus récent (ordre du cycle : le rang, puis la date). */
const chronological = (movements) =>
  [...movements].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0) || time(a.movement_datetime) - time(b.movement_datetime) || a.id - b.id);

/** Nature de chaque mouvement : le premier IN actif est l'arrivée, les IN suivants sont des retours. */
function kindsOf(movements) {
  const arrival = chronological(movements).find((movement) => movement.movement_type === 'IN' && !movement.cancelled_at);
  return (movement) => (movement.movement_type === 'OUT' ? 'exit' : movement === arrival ? 'arrival' : 'return');
}

const brief = (movement) => (movement ? { id: movement.id, movement_type: movement.movement_type, movement_datetime: iso(movement.movement_datetime) } : null);

/** Ce qui s'est passé entre ce mouvement et le suivant (ou maintenant). null pour un mouvement annulé. */
function spanOf(movement, next, { processed, now }) {
  if (movement.cancelled_at) return null;
  const from = iso(movement.movement_datetime);
  if (movement.movement_type === 'IN') {
    return next
      ? { kind: 'yard', from, to: iso(next.movement_datetime), minutes: minutesBetween(from, next.movement_datetime), outcome: 'left' }
      : { kind: 'yard', from, to: null, minutes: minutesBetween(from, now), outcome: 'on_yard' };
  }
  if (next) return { kind: 'outside', from, to: iso(next.movement_datetime), minutes: minutesBetween(from, next.movement_datetime), outcome: 'returned' };
  // Dernière sortie d'un conteneur traité : elle est définitive, il n'y a plus de durée à compter.
  if (processed) return { kind: 'outside', from, to: null, minutes: null, outcome: 'final' };
  return { kind: 'outside', from, to: null, minutes: minutesBetween(from, now), outcome: 'outside' };
}

/** Bon sans son instantané (déjà présenté à part) ni code ; le nom de l'émetteur, lui, est gardé. */
function slipOf(document) {
  if (!document) return null;
  const { snapshot, ...slip } = document;
  return { ...slip, issued_by_name: snapshot?.issuer?.name ?? null };
}

const containerCard = (container) => ({
  id: container.id,
  container_number: container.container_number,
  type: container.type,
  state: container.state,
  category: container.category ?? null,
  status: container.status,
  is_processed: Boolean(container.is_processed),
});

/**
 * Rapport d'un mouvement : qui, quand, avec quel véhicule et quel chauffeur, la mission du véhicule, le bon
 * de sortie (OUT), les mouvements voisins et la durée qui a suivi, et le temps de séjour du conteneur.
 * @returns le rapport, ou null si le conteneur n'existe pas (404 si le mouvement n'est pas le sien).
 */
async function movementReport(containerId, movementId, { now = new Date() } = {}) {
  const container = await containerModel.findById(containerId);
  if (!container) return null;
  const movements = container.movements ?? [];
  const movement = movements.find((candidate) => candidate.id === Number(movementId));
  if (!movement) throw httpError(404, 'Mouvement introuvable.');

  const active = chronological(movements.filter((candidate) => !candidate.cancelled_at));
  const index = movement.cancelled_at ? -1 : active.indexOf(movement);
  const previous = index > 0 ? active[index - 1] : null;
  const next = index >= 0 ? (active[index + 1] ?? null) : null;

  const isExit = movement.movement_type === 'OUT';
  // Lectures l'une après l'autre : peu nombreuses, et dans l'ordre où le rapport les présente.
  const slip = isExit ? await exitDocuments.findByMovementId(movement.id) : null;
  const live = await movementModel.findParties(movement.id);
  const mission = isExit ? await movementModel.findMission(movement.id) : null;

  return {
    container: containerCard(container),
    movement: {
      id: movement.id,
      seq: movement.seq,
      kind: kindsOf(movements)(movement),
      movement_type: movement.movement_type,
      movement_datetime: iso(movement.movement_datetime),
      source: movement.source ?? 'app',
      created_at: iso(movement.created_at) ?? null,
      user_full_name: movement.user_full_name ?? null,
      cancelled_at: iso(movement.cancelled_at) ?? null,
      cancelled_by_full_name: movement.cancelled_by_full_name ?? null,
      cancel_reason: movement.cancel_reason ?? null,
    },
    // Le bon fige le véhicule et le chauffeur au moment de la sortie : c'est ce qu'il faut montrer.
    vehicle: slip?.snapshot?.vehicle ?? live.vehicle,
    driver: slip?.snapshot?.driver ?? live.driver,
    mission,
    exit_document: slipOf(slip),
    previous: brief(previous),
    next: brief(next),
    span: spanOf(movement, next, { processed: Boolean(container.is_processed), now }),
    dwell: container.dwell ?? null,
  };
}

/**
 * Historique complet d'un conteneur (PDF « en un clic ») : fiche, temps de séjour, chaque mouvement du plus
 * ancien au plus récent avec son bon, et le décompte de ce qui s'est passé.
 * @returns l'historique, ou null si le conteneur n'existe pas.
 */
async function containerHistory(containerId, { now = new Date() } = {}) {
  const container = await containerModel.findById(containerId);
  if (!container) return null;
  const slips = await exitDocuments.listByContainer(container.id);
  const slipByMovement = new Map(slips.map((slip) => [slip.movement_id, slip]));
  const kind = kindsOf(container.movements ?? []);

  const movements = chronological(container.movements ?? []).map((movement) => ({
    ...movement,
    kind: kind(movement),
    exit_document: slipOf(slipByMovement.get(movement.id) ?? null),
  }));
  const activeOf = (wanted) => movements.filter((movement) => movement.kind === wanted && !movement.cancelled_at).length;

  return {
    container,
    movements,
    dwell: container.dwell ?? null,
    summary: {
      movements: movements.length,
      exits: activeOf('exit'),
      returns: activeOf('return'),
      cancelled: movements.filter((movement) => movement.cancelled_at).length,
      slips: slips.length,
      cancelled_slips: slips.filter((slip) => slip.cancelled_at).length,
    },
    generated_at: now.toISOString(),
  };
}

module.exports = { movementReport, containerHistory };
