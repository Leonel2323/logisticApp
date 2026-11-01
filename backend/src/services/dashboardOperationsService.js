// Pilotage opérationnel : clients, bookings, conteneurs et mouvements (GET /dashboard/operations…).
//
// - Définitions des KPI (une seule source, réutilisée) :
//   · bookings actifs      = bookings non supprimés dont le statut calculé n'est pas « cloture » ;
//   · bookings clôturés    = clôturés dont la dernière sortie active tombe dans la période ;
//   · sur le parc          = conteneurs dont le dernier mouvement actif est une arrivée (IN) ;
//   · séjour sur le parc   = depuis la première arrivée active (même règle que la fiche) ;
//   · entrées / sorties    = mouvements IN / OUT actifs datés de la période (heure de Douala) ;
//   · clients actifs       = clients dont au moins un conteneur est entré ou sorti dans la période ;
//   · reste à encaisser    = factures émises − encaissé net, par dossier facturé (jamais négatif) ;
//   · à rembourser         = trop-perçu des dossiers facturés ou annulés ;
//   · facturé / reçu       = factures émises (spécimens compris) / provisions et règlements non annulés,
//                            datés de la période (heure de Douala) ; les remboursements ne sont pas déduits.
// - La facturation n'est jamais mise en cache : un encaissement ou une facture se voit aussitôt.
// - Chaque flux est comparé à la période précédente de même longueur ; les effectifs (parc,
//   statuts) sont ceux du moment. Aucune valeur n'est estimée ni extrapolée.
// - Réponses sans libellé (codes, nombres, jours AAAA-MM-JJ) : l'écran traduit.
// - Droits : chaque bloc exige la permission de sa source. Un bloc en échec vaut null et figure
//   dans `unavailable` : le reste du tableau de bord reste servi.
const bookingModel = require('../models/bookingModel');
const clientModel = require('../models/clientModel');
const billingModel = require('../models/billingDashboardModel');
const settingsService = require('./settingsService');
const dashboardModel = require('../models/dashboardModel');
const model = require('../models/dashboardOperationsModel');
const { resolvePeriod } = require('./dashboardPeriod');
const { block, runBlocks, oldest, cachedValue } = require('./dashboardBlocks');
const { doualaToday, addDays, daysBetween } = require('../constants/drivers');
const { CONTAINER_TYPES, CONTAINER_STATES, CONTAINER_STATUSES } = require('../constants/containers');
const {
  SERIES_DAY_MAX_DAYS,
  SERIES_WEEK_MAX_DAYS,
  DUE_SOON_DAYS,
  OPERATIONS_LIST_LIMIT,
  OLDEST_ON_YARD_LIMIT,
  TOP_CLIENTS_LIMIT,
  ACTIVITY_LIMIT,
  OPERATIONS_ALERTS,
  OPERATIONS_PERMISSIONS,
  OPERATIONS_ACTIVITY_PERMISSIONS,
} = require('../constants/dashboard');

// Les blocs du pilotage ont des noms déjà pris par l'ancien tableau de bord : cache séparé.
const NAMESPACE = 'ops:';
const MINUTES_PER_DAY = 24 * 60;

const round1 = (value) => Math.round(value * 10) / 10;
const zeros = (keys) => Object.fromEntries(keys.map((key) => [key, 0]));
const bounds = ({ date_from, date_to }) => ({ date_from, date_to });
/** Jours civils écoulés (Douala) depuis un instant, jamais négatifs. */
const daysSince = (instant, today) => (instant ? Math.max(daysBetween(doualaToday(new Date(instant)), today), 0) : null);

/** Période précédente, de même longueur, juste avant la période demandée. */
function previousPeriod({ date_from: from, days }) {
  return { date_from: addDays(from, -days), date_to: addDays(from, -1), days };
}

/** Pas des séries : jour, semaine ou mois selon la longueur de la période. */
function seriesUnit(days) {
  if (days <= SERIES_DAY_MAX_DAYS) return 'day';
  if (days <= SERIES_WEEK_MAX_DAYS) return 'week';
  return 'month';
}

const weekday = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();
const monthStart = (day) => `${day.slice(0, 7)}-01`;
function nextMonth(day) {
  const [year, month] = day.split('-').map(Number);
  return month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
}

/**
 * Pas de la période : `key` = début du pas tel que la base le groupe (lundi, 1er du mois),
 * `start` / `end` = ses jours dans la période (le premier et le dernier pas peuvent être partiels).
 */
function buckets({ date_from: from, date_to: to }, unit) {
  const list = [];
  const push = (key, next) => list.push({ key, start: key < from ? from : key, end: addDays(next, -1) > to ? to : addDays(next, -1) });
  if (unit === 'day') {
    for (let day = from; day <= to; day = addDays(day, 1)) push(day, addDays(day, 1));
  } else if (unit === 'week') {
    for (let key = addDays(from, -((weekday(from) + 6) % 7)); key <= to; key = addDays(key, 7)) push(key, addDays(key, 7));
  } else {
    for (let key = monthStart(from); key <= to; key = nextMonth(key)) push(key, nextMonth(key));
  }
  return list;
}

const compared = (current, previous) => ({ current, previous });

// ---------------------------------------------------------------------------
// Vue d'ensemble (getOverview)
// ---------------------------------------------------------------------------

async function loadBookings(period, previous) {
  const [stats, created, createdBefore, closed, closedBefore] = await Promise.all([
    bookingModel.getListStats(),
    dashboardModel.countBookingsCreated(bounds(period)),
    dashboardModel.countBookingsCreated(bounds(previous)),
    model.countBookingsClosed(bounds(period)),
    model.countBookingsClosed(bounds(previous)),
  ]);
  return {
    bookings: {
      total: stats.total,
      actifs: stats.total - stats.by_status.cloture,
      par_statut: stats.by_status,
      conteneurs_restants: stats.remaining_containers,
      conteneurs_en_retard: stats.late_containers,
      crees: compared(created, createdBefore),
      clotures: compared(closed, closedBefore),
    },
  };
}

async function loadContainers(today) {
  const [breakdown, yard, oldestRows] = await Promise.all([
    dashboardModel.containerBreakdown(),
    model.yardBreakdown(),
    model.oldestOnYard(OLDEST_ON_YARD_LIMIT),
  ]);

  const parStatut = zeros(CONTAINER_STATUSES);
  let total = 0;
  breakdown.forEach(({ status, count }) => {
    total += count;
    if (status in parStatut) parStatut[status] += count;
  });

  const parType = Object.fromEntries(CONTAINER_TYPES.map((type) => [type, zeros(CONTAINER_STATES)]));
  let onYard = 0;
  let totalDays = 0;
  let maxDays = null;
  yard.forEach(({ type, state, count, total_days: days, max_days: max }) => {
    onYard += count;
    totalDays += days;
    maxDays = maxDays === null ? max : Math.max(maxDays, max);
    if (parType[type] && state in parType[type]) parType[type][state] += count;
  });

  return {
    containers: {
      total,
      par_statut: parStatut,
      sur_parc: {
        total: onYard,
        par_type: parType,
        sejour_moyen_jours: onYard > 0 ? round1(totalDays / onYard) : null,
        sejour_max_jours: maxDays === null ? null : Math.floor(maxDays),
      },
      plus_anciens: oldestRows.map((row) => ({ ...row, days_on_yard: daysSince(row.first_in, today) })),
    },
  };
}

async function loadMovements(period, previous) {
  const unit = seriesUnit(period.days);
  const [totals, totalsBefore, rows, dwell] = await Promise.all([
    model.movementTotals(bounds(period)),
    model.movementTotals(bounds(previous)),
    model.movementSeries(bounds(period), unit),
    model.exitDwell(bounds(period)),
  ]);
  const steps = buckets(period, unit);
  const series = (type) => {
    const byKey = new Map(rows.filter((row) => row.movement_type === type).map((row) => [row.bucket, row.count]));
    return steps.map(({ key }) => byKey.get(key) ?? 0);
  };
  const days = (minutes) => (minutes === null ? null : round1(minutes / MINUTES_PER_DAY));
  return {
    movements: {
      entrees: compared(totals.entrees, totalsBefore.entrees),
      sorties: compared(totals.sorties, totalsBefore.sorties),
      annulations: compared(totals.annulations, totalsBefore.annulations),
      series: { unit, buckets: steps, entrees: series('IN'), sorties: series('OUT') },
      sejour_sorties: {
        count: dwell.count,
        moyenne_jours: dwell.count > 0 ? days(dwell.avg_minutes) : null,
        mediane_jours: dwell.count > 0 ? days(dwell.median_minutes) : null,
        reconstitues: dwell.reconstructed,
      },
    },
  };
}

/**
 * Facturation : ce qui est dû maintenant (reste à encaisser, à rembourser) et les flux de la période
 * (facturé = factures émises, spécimens compris en mode test ; reçu = provisions et règlements non annulés,
 * remboursements non déduits), sur les mêmes pas que les mouvements ; clients qui doivent le plus.
 */
async function loadBilling(period, previous) {
  const unit = seriesUnit(period.days);
  const [balances, totals, totalsBefore, rows, debtors] = await Promise.all([
    billingModel.balances(),
    billingModel.flowTotals(bounds(period)),
    billingModel.flowTotals(bounds(previous)),
    billingModel.flowSeries(bounds(period), unit),
    billingModel.topDebtors(TOP_CLIENTS_LIMIT),
  ]);
  const steps = buckets(period, unit);
  const series = (kind) => {
    const byKey = new Map(rows.filter((row) => row.kind === kind).map((row) => [row.bucket, row.amount]));
    return steps.map(({ key }) => byKey.get(key) ?? 0);
  };
  return {
    facturation: {
      reste_a_encaisser: balances.to_collect,
      a_rembourser: balances.to_refund,
      dossiers_factures: balances.invoiced_files,
      specimens: balances.specimens,
      facture: compared(totals.facture, totalsBefore.facture),
      recu: compared(totals.recu, totalsBefore.recu),
      series: { unit, buckets: steps, facture: series('facture'), recu: series('recu') },
      debiteurs: debtors,
    },
  };
}

async function loadClients(period, previous) {
  const [stats, active, activeBefore, top] = await Promise.all([
    clientModel.getListStats(),
    model.countActiveClients(bounds(period)),
    model.countActiveClients(bounds(previous)),
    model.topClients(bounds(period), TOP_CLIENTS_LIMIT),
  ]);
  return { clients: { total: stats.total, actifs: compared(active, activeBefore), top } };
}

/**
 * Vue d'ensemble de la période (30 derniers jours par défaut) comparée à la précédente.
 * @param {{ date_from?: string, date_to?: string }} [filters]
 * @param {object} user - compte connecté : seuls les blocs qu'il peut lire sont calculés
 * @param {{ fresh?: boolean }} [options] - fresh : recalcule malgré le cache
 */
async function getOverview(filters, user, { fresh = false } = {}) {
  const today = doualaToday();
  const period = resolvePeriod(filters, today);
  const previous = previousPeriod(period);
  const blocks = [
    block(['bookings'], OPERATIONS_PERMISSIONS, { periodic: true, load: () => loadBookings(period, previous) }),
    block(['containers'], OPERATIONS_PERMISSIONS, { load: () => loadContainers(today) }),
    block(['movements'], OPERATIONS_PERMISSIONS, { periodic: true, load: () => loadMovements(period, previous) }),
    block(['clients'], OPERATIONS_PERMISSIONS, { periodic: true, load: () => loadClients(period, previous) }),
    block(['facturation'], OPERATIONS_PERMISSIONS, { periodic: true, cached: false, load: () => loadBilling(period, previous) }),
  ];
  const { values, computedAt, failed } = await runBlocks(blocks, user, period, today, { namespace: NAMESPACE, fresh, tolerant: true });
  return {
    period,
    previous_period: previous,
    as_of: today,
    last_updated: oldest(computedAt),
    unavailable: failed,
    ...values,
  };
}

// ---------------------------------------------------------------------------
// Alertes (getAlerts)
// ---------------------------------------------------------------------------

const firstItems = (items) => items.slice(0, OPERATIONS_LIST_LIMIT);

const ALERT_LOADERS = {
  async bookings_en_retard(today) {
    const [rows, stats] = await Promise.all([bookingModel.findLate(), bookingModel.getListStats()]);
    const items = firstItems(rows).map((row) => ({ ...row, days_late: Math.max(daysBetween(String(row.end_date).slice(0, 10), today), 0) }));
    // Le nombre vient du statut calculé de tous les bookings, pas de la liste (plafonnée).
    return { items, count: stats.by_status.retard };
  },
  async bookings_echeance_proche(today) {
    const { items, count } = await model.dueSoonBookings({ today, days: DUE_SOON_DAYS, limit: OPERATIONS_LIST_LIMIT });
    return { items: items.map((row) => ({ ...row, days_left: daysBetween(today, row.end_date) })), count };
  },
  async sorties_a_finaliser(today) {
    const { items, count } = await model.pendingExits(OPERATIONS_LIST_LIMIT);
    return { items: items.map((row) => ({ ...row, days_since_exit: daysSince(row.exited_at, today) })), count };
  },
  bookings_sans_echeance: () => model.undatedBookings(OPERATIONS_LIST_LIMIT),
  bookings_surcharges: () => model.overAttachedBookings(OPERATIONS_LIST_LIMIT),
  conteneurs_sans_client: () => model.containersWithoutClient(OPERATIONS_LIST_LIMIT),
  // Facturation : `days` = seuil des Paramètres (dit dans la règle) ; chaque ligne ouvre son dossier.
  async factures_impayees(today, limits) {
    const days = (await limits()).unpaid_days;
    const { items, count } = await billingModel.findUnpaid(addDays(today, -days), OPERATIONS_LIST_LIMIT);
    return { days, count, items: items.map((item) => ({ id: item.file_id, ...item, days_overdue: daysBetween(item.oldest_invoice_on, today) })) };
  },
  async pieces_manquantes(today, limits) {
    const days = (await limits()).missing_receipt_days;
    const { items, count } = await billingModel.findMissingReceipts(addDays(today, -days), OPERATIONS_LIST_LIMIT);
    return { days, count, items: items.map((item) => ({ id: item.file_id, ...item, days_waiting: daysBetween(item.since, today) })) };
  },
  async cautions_a_recuperer(today, limits) {
    const days = (await limits()).caution_days;
    const { items, count } = await billingModel.findUnrecoveredCautions(addDays(today, -days), OPERATIONS_LIST_LIMIT);
    return { days, count, items: items.map(({ line_id: lineId, ...item }) => ({ id: lineId, ...item, days_held: daysBetween(item.since, today) })) };
  },
};

/**
 * Seuils d'alerte de facturation en vigueur (Paramètres versionnés), lus une fois pour les trois alertes puis
 * gardés dans le cache du tableau de bord (5 min, « Actualiser » les relit). Les alertes elles-mêmes restent
 * calculées à chaque appel : sans ce cache, chacune attendait les seuils avant sa requête (deux allers-retours).
 */
const thresholds = (today, { fresh = false } = {}) =>
  cachedValue(`seuils-alertes:${today}`, () => settingsService.getCurrent('alert_thresholds', today), { fresh });

const ALERT_PERMISSIONS = Object.fromEntries(OPERATIONS_ALERTS.map(({ key, permission }) => [key, permission]));

/**
 * Alertes du moment, de la plus urgente à la moins urgente. Chacune : gravité fixe, nombre réel,
 * premières lignes (20) datées. Les alertes non autorisées sont absentes, celles en panne aussi
 * (listées dans `unavailable`).
 * @param {object} user
 * @param {{ fresh?: boolean }} [options]
 */
async function getAlerts(user, { fresh = false } = {}) {
  const today = doualaToday();
  const limits = () => thresholds(today, { fresh });
  const blocks = OPERATIONS_ALERTS.map(({ key, billing }) =>
    block([key], ALERT_PERMISSIONS, { cached: !billing, load: async () => ({ [key]: await ALERT_LOADERS[key](today, limits) }) })
  );
  const { values, computedAt, failed } = await runBlocks(blocks, user, { date_from: today, date_to: today }, today, {
    namespace: NAMESPACE,
    fresh,
    tolerant: true,
  });
  const alerts = OPERATIONS_ALERTS.filter(({ key }) => values[key]).map(({ key, severity }) => ({ key, severity, ...values[key] }));
  return {
    as_of: today,
    last_updated: oldest(computedAt),
    unavailable: failed,
    total: alerts.reduce((sum, alert) => sum + alert.count, 0),
    alerts,
  };
}

// ---------------------------------------------------------------------------
// Activité récente (getActivity)
// ---------------------------------------------------------------------------

/**
 * Derniers mouvements enregistrés par l'équipe (annulations signalées) et derniers bookings.
 * @param {object} user
 * @param {{ fresh?: boolean }} [options]
 */
async function getActivity(user, { fresh = false } = {}) {
  const today = doualaToday();
  const blocks = [
    block(['derniers_mouvements'], OPERATIONS_ACTIVITY_PERMISSIONS, {
      load: async () => ({ derniers_mouvements: await model.recentMovements(ACTIVITY_LIMIT) }),
    }),
    block(['derniers_bookings'], OPERATIONS_ACTIVITY_PERMISSIONS, {
      load: async () => ({ derniers_bookings: await model.recentBookings(ACTIVITY_LIMIT) }),
    }),
  ];
  const { values, computedAt, failed } = await runBlocks(blocks, user, { date_from: today, date_to: today }, today, {
    namespace: NAMESPACE,
    fresh,
    tolerant: true,
  });
  return { last_updated: oldest(computedAt), unavailable: failed, ...values };
}

module.exports = { getOverview, getAlerts, getActivity };
