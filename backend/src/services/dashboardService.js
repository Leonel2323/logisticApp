// Tableau de bord : indicateurs, graphiques, alertes et activité récente.
//
// - Règles métier réutilisées, jamais dupliquées : statut des bookings, permis des chauffeurs,
//   anomalies de carburant, solde de caisse viennent des modèles qui les définissent.
// - Réponses sans libellé : seulement des codes (types, états, jours AAAA-MM-JJ) et des nombres.
//   L'écran les traduit, dans la langue de l'utilisateur.
// - Droits : chaque bloc exige la permission de sa source (STATS_PERMISSIONS…). Un bloc non
//   autorisé n'est ni calculé ni renvoyé. Le cache ne contient que des blocs : un utilisateur ne
//   reçoit jamais le bloc d'un autre rôle.
// - Cache de 5 minutes par bloc (période comprise), borné en taille ; `last_updated` est l'heure
//   du calcul le plus ancien parmi les blocs renvoyés.
// - Une période vide donne des zéros et des listes vides, jamais une erreur.
const bookingModel = require('../models/bookingModel');
const clientModel = require('../models/clientModel');
const driverModel = require('../models/driverModel');
const fuelModel = require('../models/fuelModel');
const cashModel = require('../models/cashTransactionModel');
const dashboardModel = require('../models/dashboardModel');
const { block, runBlocks, oldest, clearCache } = require('./dashboardBlocks');
const { resolvePeriod } = require('./dashboardPeriod');
const { CONTAINER_TYPES, CONTAINER_STATES, CONTAINER_STATUSES } = require('../constants/containers');
const { VEHICLE_TYPES, ALL_VEHICLE_TYPES, VEHICLE_STATUSES } = require('../constants/vehicles');
const { EXPIRY_WARNING_DAYS, doualaToday, addDays, daysBetween } = require('../constants/drivers');
const {
  TOP_LIMIT,
  FUEL_CHART_LIMIT,
  ALERT_LIST_LIMIT,
  ACTIVITY_LIMIT,
  MAINTENANCE_ALERT_DAYS,
  FUEL_ANOMALY_DAYS,
  STOCK_ALERT_THRESHOLDS,
  CURRENCY,
  STATS_PERMISSIONS,
  CHART_PERMISSIONS,
  ALERT_PERMISSIONS,
  ACTIVITY_PERMISSIONS,
} = require('../constants/dashboard');


const round2 = (value) => Math.round(Number(value) * 100) / 100;
const zeros = (keys) => Object.fromEntries(keys.map((key) => [key, 0]));

// ---------------------------------------------------------------------------
// Période (règle partagée : dashboardPeriod)
// ---------------------------------------------------------------------------

/** Bornes seules, telles que les modèles les attendent. */
const bounds = ({ date_from, date_to }) => ({ date_from, date_to });

/** Chaque jour de la période, du premier au dernier. */
function eachDay({ date_from: from, days }) {
  return Array.from({ length: days }, (_, index) => addDays(from, index));
}

// ---------------------------------------------------------------------------
// Blocs : droits, cache, assemblage
// ---------------------------------------------------------------------------

// Mécanique partagée avec le pilotage opérationnel (dashboardBlocks) : un bloc en échec fait
// échouer la réponse, comme avant.
const run = (blocks, user, period, today) => runBlocks(blocks, user, period, today);

// ---------------------------------------------------------------------------
// Indicateurs (getGlobalStats)
// ---------------------------------------------------------------------------

async function loadBookings(period) {
  const [stats, created] = await Promise.all([bookingModel.getListStats(), dashboardModel.countBookingsCreated(bounds(period))]);
  return {
    bookings: {
      total: stats.total,
      en_attente: stats.by_status.en_attente,
      en_cours: stats.by_status.en_cours,
      cloture: stats.by_status.cloture,
      retard: stats.by_status.retard,
      conteneurs_restants: stats.remaining_containers,
      conteneurs_en_retard: stats.late_containers,
      crees_periode: created,
    },
  };
}

/** Décompte des conteneurs par type, état et statut, tel que les deux graphiques et les KPIs le lisent. */
function tallyContainers(rows) {
  const tally = {
    total: 0,
    par_type: zeros(CONTAINER_TYPES),
    par_etat: zeros(CONTAINER_STATES),
    par_statut: zeros(CONTAINER_STATUSES),
    traites: 0,
    non_traites: 0,
  };
  rows.forEach(({ type, state, status, is_processed: processed, count }) => {
    tally.total += count;
    tally.par_type[type] = (tally.par_type[type] ?? 0) + count;
    tally.par_etat[state] = (tally.par_etat[state] ?? 0) + count;
    tally.par_statut[status] = (tally.par_statut[status] ?? 0) + count;
    if (processed) tally.traites += count;
    else tally.non_traites += count;
  });
  return tally;
}

async function loadContainers(period) {
  const [rows, processedInPeriod] = await Promise.all([
    dashboardModel.containerBreakdown(),
    dashboardModel.countProcessedContainers(bounds(period)),
  ]);
  return { containers: { ...tallyContainers(rows), traites_periode: processedInPeriod } };
}

async function loadClients() {
  const stats = await clientModel.getListStats();
  return { clients: { total: stats.total, par_type: stats.by_type } };
}

async function loadVehicles() {
  const rows = await dashboardModel.vehicleBreakdown();
  // Les types actuels figurent toujours ; l'ancienne remorque seulement s'il en reste.
  const parType = zeros(VEHICLE_TYPES);
  const parStatut = zeros(VEHICLE_STATUSES);
  let total = 0;
  rows.forEach(({ type, status, count }) => {
    total += count;
    if (ALL_VEHICLE_TYPES.includes(type)) parType[type] = (parType[type] ?? 0) + count;
    if (status in parStatut) parStatut[status] += count;
  });
  return { vehicles: { total, par_type: parType, par_statut: parStatut } };
}

async function loadDrivers() {
  const stats = await driverModel.getStats();
  return {
    drivers: {
      total: stats.total,
      actifs: stats.active,
      inactifs: stats.inactive,
      permis_expires: stats.expired_permits,
      permis_expirant: stats.expiring_permits,
      permis_expirant_jours: stats.expiring_days,
      sans_permis: stats.without_permit,
    },
  };
}

async function loadFuel(period) {
  const totals = await dashboardModel.fuelTotals(bounds(period));
  return {
    fuel: {
      ravitaillements: totals.count,
      total_litres: totals.total_liters,
      total_montant: totals.total_amount,
      // Moyenne pondérée par les litres (montant total / litres totaux) ; 0 sans litre.
      cout_moyen_litre: totals.total_liters > 0 ? round2(totals.total_amount / totals.total_liters) : 0,
    },
  };
}

async function loadSales(period, today) {
  const sales = await dashboardModel.salesTotals(bounds(period), { today, monthStart: `${today.slice(0, 7)}-01` });
  return {
    sales: { total_ventes: sales.count, ca_periode: sales.period_amount, ca_jour: sales.day_amount, ca_mois: sales.month_amount },
  };
}

async function loadCash(period) {
  const [balance, totals] = await Promise.all([cashModel.getBalance(), dashboardModel.cashTotals(bounds(period))]);
  return { cash: { solde_actuel: round2(balance), total_in: totals.total_in, total_out: totals.total_out } };
}

/**
 * Indicateurs globaux. Les effectifs (clients, véhicules, chauffeurs) sont ceux du moment ; les
 * flux (carburant, ventes, caisse, créations) portent sur la période, sauf `ca_jour` et `ca_mois`
 * qui suivent toujours le jour et le mois en cours.
 * @param {{ date_from?: string, date_to?: string }} [filters] - défaut : 30 derniers jours
 * @param {object} user - compte connecté : seuls les blocs qu'il peut lire sont calculés
 */
async function getGlobalStats(filters, user) {
  const today = doualaToday();
  const period = resolvePeriod(filters, today);
  const blocks = [
    block(['bookings'], STATS_PERMISSIONS, { periodic: true, load: () => loadBookings(period) }),
    block(['containers'], STATS_PERMISSIONS, { periodic: true, load: () => loadContainers(period) }),
    block(['clients'], STATS_PERMISSIONS, { load: loadClients }),
    block(['vehicles'], STATS_PERMISSIONS, { load: loadVehicles }),
    block(['drivers'], STATS_PERMISSIONS, { load: loadDrivers }),
    block(['fuel'], STATS_PERMISSIONS, { periodic: true, load: () => loadFuel(period) }),
    block(['sales'], STATS_PERMISSIONS, { periodic: true, load: () => loadSales(period, today) }),
    block(['cash'], STATS_PERMISSIONS, { periodic: true, load: () => loadCash(period) }),
  ];
  const { values, computedAt } = await run(blocks, user, period, today);
  return { period, currency: CURRENCY, last_updated: oldest(computedAt), ...values };
}

// ---------------------------------------------------------------------------
// Graphiques (getChartsData)
// ---------------------------------------------------------------------------

/** Série Chart.js à un seul jeu de données. */
const chart = (labels, data, unit) => ({ labels, datasets: [{ data }], unit });

/** Valeurs par jour, zéro les jours sans donnée ; les jours hors période sont ignorés. */
function dailySeries(period, rows, pick = () => true) {
  const byDay = new Map(rows.filter(pick).map(({ day, amount, count }) => [day, amount ?? count]));
  return eachDay(period).map((day) => byDay.get(day) ?? 0);
}

async function loadSalesEvolution(period) {
  const rows = await dashboardModel.salesByDay(bounds(period));
  return { ca_evolution_30j: chart(eachDay(period), dailySeries(period, rows), CURRENCY) };
}

async function loadContainerCharts() {
  const tally = tallyContainers(await dashboardModel.containerBreakdown());
  return {
    containers_par_type: chart(CONTAINER_TYPES.slice(), CONTAINER_TYPES.map((type) => tally.par_type[type]), 'count'),
    containers_par_etat: chart(CONTAINER_STATES.slice(), CONTAINER_STATES.map((state) => tally.par_etat[state]), 'count'),
  };
}

async function loadMovements(period) {
  const rows = await dashboardModel.movementsByDay(bounds(period));
  const series = (type) => dailySeries(period, rows, (row) => row.movement_type === type);
  return {
    mouvements_in_out_30j: {
      labels: eachDay(period),
      datasets: [
        { label: 'IN', data: series('IN') },
        { label: 'OUT', data: series('OUT') },
      ],
      unit: 'count',
    },
  };
}

async function loadTopClients(period) {
  const rows = await dashboardModel.topClientsByRevenue(bounds(period), TOP_LIMIT);
  return { top5_clients_ca: chart(rows.map((row) => row.name), rows.map((row) => row.amount), CURRENCY) };
}

async function loadTopVehicles(period) {
  const rows = await dashboardModel.topVehiclesByMissions(bounds(period), TOP_LIMIT);
  return { top5_vehicles_missions: chart(rows.map((row) => row.plate_number), rows.map((row) => row.count), 'count') };
}

async function loadFuelByVehicle(period) {
  const rows = await dashboardModel.fuelByVehicle(bounds(period), FUEL_CHART_LIMIT);
  return { consommation_carburant_par_vehicle: chart(rows.map((row) => row.plate_number), rows.map((row) => row.liters), 'L') };
}

/**
 * Données prêtes pour Chart.js : { labels, datasets: [{ data }] } et l'unité (`XAF`, `L`, `count`).
 * Les séries par jour ont un point par jour de la période (zéro quand rien ne s'est passé) ; les
 * clés `_30j` gardent leur nom mais suivent la période demandée (30 jours par défaut).
 * @param {{ date_from?: string, date_to?: string }} [filters]
 * @param {object} user
 */
async function getChartsData(filters, user) {
  const today = doualaToday();
  const period = resolvePeriod(filters, today);
  const blocks = [
    block(['ca_evolution_30j'], CHART_PERMISSIONS, { periodic: true, load: () => loadSalesEvolution(period) }),
    block(['containers_par_type', 'containers_par_etat'], CHART_PERMISSIONS, { load: loadContainerCharts }),
    block(['mouvements_in_out_30j'], CHART_PERMISSIONS, { periodic: true, load: () => loadMovements(period) }),
    block(['top5_clients_ca'], CHART_PERMISSIONS, { periodic: true, load: () => loadTopClients(period) }),
    block(['top5_vehicles_missions'], CHART_PERMISSIONS, { periodic: true, load: () => loadTopVehicles(period) }),
    block(['consommation_carburant_par_vehicle'], CHART_PERMISSIONS, { periodic: true, load: () => loadFuelByVehicle(period) }),
  ];
  const { values, computedAt } = await run(blocks, user, period, today);
  return { period, currency: CURRENCY, last_updated: oldest(computedAt), ...values };
}

// ---------------------------------------------------------------------------
// Alertes (getAlerts)
// ---------------------------------------------------------------------------

/** Une alerte : ses premiers éléments (liste bornée) et son nombre réel. */
const alert = (items, count = items.length) => ({ items: items.slice(0, ALERT_LIST_LIMIT), count });

async function loadLateBookings(today) {
  const [rows, stats] = await Promise.all([bookingModel.findLate(), bookingModel.getListStats()]);
  const items = rows.map((row) => ({
    id: row.id,
    booking_number: row.booking_number,
    days_late: Math.max(daysBetween(String(row.end_date).slice(0, 10), today), 0),
    remaining: row.remaining,
    client_name: row.client_name ?? null,
  }));
  // Le nombre vient du statut calculé de tous les bookings, pas de la liste (elle est plafonnée).
  return alert(items, stats.by_status.retard);
}

async function loadExpiredPermits() {
  const rows = await driverModel.getExpiredPermits();
  const items = rows.map((row) => ({
    id: row.id,
    first_name: row.first_name,
    last_name: row.last_name,
    permit_expiry: row.permit_expiry,
    days_overdue: Math.abs(row.permit_days_left),
  }));
  return alert(items);
}

async function loadExpiringPermits() {
  const rows = await driverModel.getExpiringPermits(EXPIRY_WARNING_DAYS);
  const items = rows.map((row) => ({
    id: row.id,
    first_name: row.first_name,
    last_name: row.last_name,
    permit_expiry: row.permit_expiry,
    days_left: row.permit_days_left,
  }));
  return alert(items);
}

async function loadMaintenance(today) {
  const rows = await dashboardModel.vehiclesInMaintenance();
  const items = rows
    .map((row) => ({
      id: row.id,
      plate_number: row.plate_number,
      // Jours civils à Douala : une mise en maintenance à 00 h 30 compte pour le jour même.
      days_in_maintenance: Math.max(daysBetween(doualaToday(new Date(row.maintenance_since)), today), 0),
    }))
    .filter((row) => row.days_in_maintenance >= MAINTENANCE_ALERT_DAYS)
    .sort((a, b) => b.days_in_maintenance - a.days_in_maintenance || a.plate_number.localeCompare(b.plate_number));
  return alert(items);
}

async function loadFuelAnomalies(today) {
  const { data, pagination } = await fuelModel.detectAnomalies(null, {
    date_from: addDays(today, -(FUEL_ANOMALY_DAYS - 1)),
    date_to: today,
    page: 1,
    limit: ALERT_LIST_LIMIT,
  });
  const items = data.map((transaction) => {
    const types = transaction.anomalies.map((anomaly) => anomaly.code);
    return {
      id: transaction.id,
      vehicle_plate: transaction.vehicle?.plate_number ?? null,
      anomaly_type: types[0] ?? null,
      anomaly_types: types,
      transaction_date: transaction.transaction_date,
    };
  });
  return alert(items, pagination.total);
}

async function loadCriticalStock() {
  const rows = await dashboardModel.pendingContainersByType();
  const items = rows
    .map(({ type, count }) => ({ type, count, threshold: STOCK_ALERT_THRESHOLDS[type] }))
    // Critique : strictement au-dessus du seuil. Un type sans seuil n'alerte jamais.
    .filter((row) => row.threshold !== undefined && row.count > row.threshold)
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
  return alert(items);
}

/**
 * Alertes actives. Chaque liste est bornée (50) ; `counts` donne le nombre réel de chacune et
 * `total` leur somme. Les alertes dont l'utilisateur n'a pas la permission sont absentes.
 * Les anomalies de carburant (détection de fraude) exigent `fuel:anomalies`.
 * @param {object} user
 */
async function getAlerts(user) {
  const today = doualaToday();
  const blocks = [
    block(['bookings_en_retard'], ALERT_PERMISSIONS, { load: async () => ({ bookings_en_retard: await loadLateBookings(today) }) }),
    block(['permis_expires'], ALERT_PERMISSIONS, { load: async () => ({ permis_expires: await loadExpiredPermits() }) }),
    block(['permis_expirant_30j'], ALERT_PERMISSIONS, { load: async () => ({ permis_expirant_30j: await loadExpiringPermits() }) }),
    block(['vehicles_maintenance_7j'], ALERT_PERMISSIONS, { load: async () => ({ vehicles_maintenance_7j: await loadMaintenance(today) }) }),
    block(['anomalies_carburant'], ALERT_PERMISSIONS, { load: async () => ({ anomalies_carburant: await loadFuelAnomalies(today) }) }),
    block(['stock_containers_critique'], ALERT_PERMISSIONS, { load: async () => ({ stock_containers_critique: await loadCriticalStock() }) }),
  ];
  const { values, computedAt } = await run(blocks, user, { date_from: today, date_to: today }, today);

  const lists = {};
  const counts = {};
  Object.entries(values).forEach(([key, { items, count }]) => {
    lists[key] = items;
    counts[key] = count;
  });
  return {
    as_of: today,
    last_updated: oldest(computedAt),
    counts,
    total: Object.values(counts).reduce((sum, count) => sum + count, 0),
    ...lists,
  };
}

// ---------------------------------------------------------------------------
// Activité récente (getRecentActivity)
// ---------------------------------------------------------------------------

/**
 * Derniers conteneurs traités, ravitaillements et bookings (10 chacun, le plus récent d'abord).
 * @param {object} user
 */
async function getRecentActivity(user) {
  const today = doualaToday();
  const blocks = [
    block(['derniers_containers_traites'], ACTIVITY_PERMISSIONS, {
      load: async () => ({ derniers_containers_traites: await dashboardModel.recentProcessedContainers(ACTIVITY_LIMIT) }),
    }),
    block(['derniers_ravitaillements'], ACTIVITY_PERMISSIONS, {
      load: async () => ({ derniers_ravitaillements: await dashboardModel.recentFuel(ACTIVITY_LIMIT) }),
    }),
    block(['derniers_bookings'], ACTIVITY_PERMISSIONS, {
      load: async () => ({ derniers_bookings: await dashboardModel.recentBookings(ACTIVITY_LIMIT) }),
    }),
  ];
  const { values, computedAt } = await run(blocks, user, { date_from: today, date_to: today }, today);
  return { last_updated: oldest(computedAt), ...values };
}

module.exports = { resolvePeriod, getGlobalStats, getChartsData, getAlerts, getRecentActivity, clearCache };
