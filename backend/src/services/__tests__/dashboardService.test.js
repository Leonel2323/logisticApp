// Tableau de bord : règles métier, mise en forme Chart.js, droits par bloc et cache.
// Les modèles sont simulés (leurs requêtes sont testées dans dashboardModel.test.js et dans les
// tests des modèles réutilisés) ; l'horloge est figée au 19/10/2026 à 11 h, heure de Douala.
jest.mock('../../models/dashboardModel', () => ({
  containerBreakdown: jest.fn(),
  vehicleBreakdown: jest.fn(),
  countBookingsCreated: jest.fn(),
  countProcessedContainers: jest.fn(),
  fuelTotals: jest.fn(),
  salesTotals: jest.fn(),
  cashTotals: jest.fn(),
  salesByDay: jest.fn(),
  movementsByDay: jest.fn(),
  topClientsByRevenue: jest.fn(),
  topVehiclesByMissions: jest.fn(),
  fuelByVehicle: jest.fn(),
  pendingContainersByType: jest.fn(),
  vehiclesInMaintenance: jest.fn(),
  recentProcessedContainers: jest.fn(),
  recentFuel: jest.fn(),
  recentBookings: jest.fn(),
}));
jest.mock('../../models/bookingModel', () => ({ getListStats: jest.fn(), findLate: jest.fn() }));
jest.mock('../../models/clientModel', () => ({ getListStats: jest.fn() }));
jest.mock('../../models/driverModel', () => ({ getStats: jest.fn(), getExpiredPermits: jest.fn(), getExpiringPermits: jest.fn() }));
jest.mock('../../models/fuelModel', () => ({ detectAnomalies: jest.fn() }));
jest.mock('../../models/cashTransactionModel', () => ({ getBalance: jest.fn() }));

const dashboardModel = require('../../models/dashboardModel');
const bookingModel = require('../../models/bookingModel');
const clientModel = require('../../models/clientModel');
const driverModel = require('../../models/driverModel');
const fuelModel = require('../../models/fuelModel');
const cashModel = require('../../models/cashTransactionModel');
const service = require('../dashboardService');

const NOW = new Date('2026-10-19T10:00:00.000Z');
const ADMIN = { id: 1, role: 'admin', is_active: true };
const SUPERVISOR = { id: 2, role: 'supervisor', is_active: true };
const OPERATOR = { id: 3, role: 'operator', is_active: true };
const VIEWER = { id: 4, role: 'viewer', is_active: true };

const DEFAULT_PERIOD = { date_from: '2026-09-20', date_to: '2026-10-19', days: 30 };

// Données d'une exploitation active.
function seedModels() {
  bookingModel.getListStats.mockResolvedValue({
    total: 114,
    by_status: { en_attente: 12, en_cours: 35, retard: 44, cloture: 23 },
    remaining_containers: 323,
    late_containers: 109,
  });
  bookingModel.findLate.mockResolvedValue([
    { id: 9, booking_number: 'BK-9', end_date: '2026-10-09', client_name: 'SOBRO TRANSIT', remaining: 4 },
    { id: 10, booking_number: 'BK-10', end_date: '2026-10-18', client_name: null, remaining: 1 },
  ]);
  clientModel.getListStats.mockResolvedValue({
    total: 30,
    by_type: { intermediaire: 5, imp_exp: 20, hinterland: 3, particulier: 2 },
  });
  driverModel.getStats.mockResolvedValue({
    total: 20,
    active: 17,
    inactive: 3,
    expired_permits: 2,
    expiring_permits: 4,
    without_permit: 1,
    expiring_days: 30,
  });
  driverModel.getExpiredPermits.mockResolvedValue([
    { id: 3, first_name: 'Awa', last_name: 'Ndiaye', permit_expiry: '2026-10-09', permit_days_left: -10, phone: '+237699001122' },
  ]);
  driverModel.getExpiringPermits.mockResolvedValue([
    { id: 4, first_name: 'Paul', last_name: 'Mbarga', permit_expiry: '2026-10-24', permit_days_left: 5, phone: '+237699001123' },
  ]);
  fuelModel.detectAnomalies.mockResolvedValue({
    data: [
      {
        id: 31,
        transaction_date: '2026-10-17',
        vehicle: { id: 7, plate_number: 'TRSRLT0018' },
        anomalies: [{ code: 'consommation_elevee' }, { code: 'prix_litre_eleve' }],
      },
    ],
    pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
  });
  cashModel.getBalance.mockResolvedValue('1250000.50');

  dashboardModel.containerBreakdown.mockResolvedValue([
    { type: '40FT', state: 'PLEIN', status: 'en_attente', is_processed: false, count: 91 },
    { type: '40FT', state: 'PLEIN', status: 'traite', is_processed: true, count: 52 },
    { type: '20FT', state: 'VIDE', status: 'en_cours', is_processed: false, count: 16 },
    { type: '10FT', state: 'PLEIN', status: 'traite', is_processed: true, count: 54 },
  ]);
  dashboardModel.vehicleBreakdown.mockResolvedValue([
    { type: 'TRACTEUR_SEMI', status: 'disponible', count: 6 },
    { type: 'TRACTEUR_SEMI', status: 'en_mission', count: 3 },
    { type: 'PORTEUR', status: 'maintenance', count: 2 },
    { type: 'REMORQUE', status: 'disponible', count: 1 },
  ]);
  dashboardModel.countBookingsCreated.mockResolvedValue(7);
  dashboardModel.countProcessedContainers.mockResolvedValue(12);
  dashboardModel.fuelTotals.mockResolvedValue({ count: 3, total_liters: 470.5, total_amount: 390100 });
  dashboardModel.salesTotals.mockResolvedValue({ count: 4, period_amount: 1200000, day_amount: 300000, month_amount: 800000.5 });
  dashboardModel.cashTotals.mockResolvedValue({ total_in: 500000, total_out: 120000 });
  dashboardModel.salesByDay.mockResolvedValue([
    { day: '2026-10-18', amount: 150000 },
    { day: '2026-10-19', amount: 300000 },
  ]);
  dashboardModel.movementsByDay.mockResolvedValue([
    { day: '2026-10-18', movement_type: 'IN', count: 5 },
    { day: '2026-10-19', movement_type: 'IN', count: 2 },
    { day: '2026-10-19', movement_type: 'OUT', count: 1 },
  ]);
  dashboardModel.topClientsByRevenue.mockResolvedValue([
    { client_id: 5, name: 'SOBRO TRANSIT', amount: 900000 },
    { client_id: 6, name: 'AFRICA FREIGHT', amount: 300000 },
  ]);
  dashboardModel.topVehiclesByMissions.mockResolvedValue([{ vehicle_id: 7, plate_number: 'TRSRLT0018', count: 9 }]);
  dashboardModel.fuelByVehicle.mockResolvedValue([{ vehicle_id: 7, plate_number: 'TRSRLT0018', liters: 260.5 }]);
  dashboardModel.pendingContainersByType.mockResolvedValue([
    { type: '40FT', count: 140 },
    { type: '20FT', count: 100 },
    { type: '10FT', count: 12 },
  ]);
  dashboardModel.vehiclesInMaintenance.mockResolvedValue([
    { id: 12, plate_number: 'CMSRNO0017', maintenance_since: new Date('2026-10-08T09:00:00.000Z') },
    { id: 13, plate_number: 'TRSRNO0020', maintenance_since: new Date('2026-10-14T09:00:00.000Z') },
    { id: 14, plate_number: 'RMSROU0013', maintenance_since: new Date('2026-09-30T23:30:00.000Z') },
  ]);
  dashboardModel.recentProcessedContainers.mockResolvedValue([
    { id: 501, container_number: 'MSKU1234567', updated_at: '2026-10-18T10:00:00.000Z', processed_at: '2026-10-18T09:00:00.000Z' },
  ]);
  dashboardModel.recentFuel.mockResolvedValue([{ id: 31, vehicle_plate: 'TRSRLT0018', amount: 215800, transaction_date: '2026-10-17' }]);
  dashboardModel.recentBookings.mockResolvedValue([{ id: 103, booking_number: 'BK-103', created_at: '2026-10-17T23:37:18.285Z' }]);
}

// Base vide : chaque indicateur répond à zéro.
function seedEmptyModels() {
  bookingModel.getListStats.mockResolvedValue({
    total: 0,
    by_status: { en_attente: 0, en_cours: 0, retard: 0, cloture: 0 },
    remaining_containers: 0,
    late_containers: 0,
  });
  bookingModel.findLate.mockResolvedValue([]);
  clientModel.getListStats.mockResolvedValue({
    total: 0,
    by_type: { intermediaire: 0, imp_exp: 0, hinterland: 0, particulier: 0 },
  });
  driverModel.getStats.mockResolvedValue({
    total: 0,
    active: 0,
    inactive: 0,
    expired_permits: 0,
    expiring_permits: 0,
    without_permit: 0,
    expiring_days: 30,
  });
  driverModel.getExpiredPermits.mockResolvedValue([]);
  driverModel.getExpiringPermits.mockResolvedValue([]);
  fuelModel.detectAnomalies.mockResolvedValue({ data: [], pagination: { page: 1, limit: 50, total: 0, totalPages: 0 } });
  cashModel.getBalance.mockResolvedValue('0.00');

  dashboardModel.containerBreakdown.mockResolvedValue([]);
  dashboardModel.vehicleBreakdown.mockResolvedValue([]);
  dashboardModel.countBookingsCreated.mockResolvedValue(0);
  dashboardModel.countProcessedContainers.mockResolvedValue(0);
  dashboardModel.fuelTotals.mockResolvedValue({ count: 0, total_liters: 0, total_amount: 0 });
  dashboardModel.salesTotals.mockResolvedValue({ count: 0, period_amount: 0, day_amount: 0, month_amount: 0 });
  dashboardModel.cashTotals.mockResolvedValue({ total_in: 0, total_out: 0 });
  dashboardModel.salesByDay.mockResolvedValue([]);
  dashboardModel.movementsByDay.mockResolvedValue([]);
  dashboardModel.topClientsByRevenue.mockResolvedValue([]);
  dashboardModel.topVehiclesByMissions.mockResolvedValue([]);
  dashboardModel.fuelByVehicle.mockResolvedValue([]);
  dashboardModel.pendingContainersByType.mockResolvedValue([]);
  dashboardModel.vehiclesInMaintenance.mockResolvedValue([]);
  dashboardModel.recentProcessedContainers.mockResolvedValue([]);
  dashboardModel.recentFuel.mockResolvedValue([]);
  dashboardModel.recentBookings.mockResolvedValue([]);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: NOW });
  service.clearCache();
  seedModels();
});

afterEach(() => {
  jest.useRealTimers();
});

const days = (from, to) => {
  const out = [];
  for (let day = new Date(`${from}T00:00:00Z`); day <= new Date(`${to}T00:00:00Z`); day = new Date(day.getTime() + 86400000)) {
    out.push(day.toISOString().slice(0, 10));
  }
  return out;
};

// ---------------------------------------------------------------------------
// Période
// ---------------------------------------------------------------------------

describe('resolvePeriod', () => {
  it('defaults to the last 30 days, today included (Douala)', () => {
    expect(service.resolvePeriod({}, '2026-10-19')).toEqual(DEFAULT_PERIOD);
    expect(service.resolvePeriod(undefined, '2026-10-19')).toEqual(DEFAULT_PERIOD);
  });

  it('treats empty values as absent', () => {
    expect(service.resolvePeriod({ date_from: '', date_to: null }, '2026-10-19')).toEqual(DEFAULT_PERIOD);
  });

  it('keeps an explicit period, bounds included', () => {
    expect(service.resolvePeriod({ date_from: '2026-10-01', date_to: '2026-10-10' }, '2026-10-19')).toEqual({
      date_from: '2026-10-01',
      date_to: '2026-10-10',
      days: 10,
    });
  });

  it('accepts a single day', () => {
    expect(service.resolvePeriod({ date_from: '2026-10-05', date_to: '2026-10-05' }, '2026-10-19').days).toBe(1);
  });

  it('starts 30 days before an explicit end, and ends today for an explicit start', () => {
    expect(service.resolvePeriod({ date_to: '2026-10-10' }, '2026-10-19')).toEqual({ date_from: '2026-09-11', date_to: '2026-10-10', days: 30 });
    expect(service.resolvePeriod({ date_from: '2026-10-01' }, '2026-10-19')).toEqual({ date_from: '2026-10-01', date_to: '2026-10-19', days: 19 });
  });

  it.each([
    [{ date_from: '19/10/2026' }, 'La date de début doit être une date au format AAAA-MM-JJ.'],
    [{ date_to: '2026-02-30' }, 'La date de fin doit être une date au format AAAA-MM-JJ.'],
    [{ date_from: 20261001 }, 'La date de début doit être une date au format AAAA-MM-JJ.'],
    [{ date_from: '2026-10-10', date_to: '2026-10-01' }, 'La date de début ne peut pas être postérieure à la date de fin.'],
    [{ date_from: '2026-10-25' }, 'La date de début ne peut pas être postérieure à la date de fin.'],
    [{ date_from: '2025-01-01', date_to: '2026-10-19' }, 'La période ne peut pas dépasser 366 jours.'],
  ])('rejects %j with a French message (400)', (filters, message) => {
    expect.assertions(2);
    try {
      service.resolvePeriod(filters, '2026-10-19');
    } catch (err) {
      expect(err.status).toBe(400);
      expect(err.message).toBe(message);
    }
  });

  it('accepts exactly 366 days', () => {
    expect(service.resolvePeriod({ date_from: '2025-10-19', date_to: '2026-10-19' }, '2026-10-19').days).toBe(366);
  });
});

// ---------------------------------------------------------------------------
// getGlobalStats
// ---------------------------------------------------------------------------

describe('getGlobalStats', () => {
  it('builds every KPI block from the existing rules', async () => {
    const stats = await service.getGlobalStats({}, ADMIN);

    expect(stats.period).toEqual(DEFAULT_PERIOD);
    expect(stats.currency).toBe('XAF');
    expect(stats.last_updated).toBe(NOW.toISOString());

    // Bookings : statut calculé du modèle, jamais recalculé ici.
    expect(stats.bookings).toEqual({
      total: 114,
      en_attente: 12,
      en_cours: 35,
      cloture: 23,
      retard: 44,
      conteneurs_restants: 323,
      conteneurs_en_retard: 109,
      crees_periode: 7,
    });

    expect(stats.containers).toEqual({
      total: 213,
      par_type: { '40HC': 0, '40FT': 143, '20FT': 16, '10FT': 54 },
      par_etat: { PLEIN: 197, VIDE: 16 },
      par_statut: { en_attente: 91, en_cours: 16, traite: 106 },
      traites: 106,
      non_traites: 107,
      traites_periode: 12,
    });

    expect(stats.clients).toEqual({
      total: 30,
      par_type: { intermediaire: 5, imp_exp: 20, hinterland: 3, particulier: 2 },
    });

    // Types actuels toujours présents ; l'ancienne remorque seulement s'il en reste.
    expect(stats.vehicles).toEqual({
      total: 12,
      par_type: { TRACTEUR_SEMI: 9, PORTEUR: 2, REMORQUE: 1 },
      par_statut: { disponible: 7, en_mission: 3, maintenance: 2 },
    });

    expect(stats.drivers).toEqual({
      total: 20,
      actifs: 17,
      inactifs: 3,
      permis_expires: 2,
      permis_expirant: 4,
      permis_expirant_jours: 30,
      sans_permis: 1,
    });

    expect(stats.fuel).toEqual({ ravitaillements: 3, total_litres: 470.5, total_montant: 390100, cout_moyen_litre: 829.12 });
    expect(stats.sales).toEqual({ total_ventes: 4, ca_periode: 1200000, ca_jour: 300000, ca_mois: 800000.5 });
    expect(stats.cash).toEqual({ solde_actuel: 1250000.5, total_in: 500000, total_out: 120000 });
  });

  it('asks the models for the resolved period and the Douala calendar', async () => {
    await service.getGlobalStats({ date_from: '2026-10-01', date_to: '2026-10-10' }, ADMIN);

    const period = { date_from: '2026-10-01', date_to: '2026-10-10' };
    expect(dashboardModel.fuelTotals).toHaveBeenCalledWith(period);
    expect(dashboardModel.cashTotals).toHaveBeenCalledWith(period);
    expect(dashboardModel.countBookingsCreated).toHaveBeenCalledWith(period);
    expect(dashboardModel.salesTotals).toHaveBeenCalledWith(period, { today: '2026-10-19', monthStart: '2026-10-01' });
  });

  it('uses the Douala day, not the UTC day, around midnight', async () => {
    jest.setSystemTime(new Date('2026-10-19T23:30:00.000Z')); // 00:30 le 20 à Douala
    const stats = await service.getGlobalStats({}, ADMIN);
    expect(stats.period.date_to).toBe('2026-10-20');
    expect(dashboardModel.salesTotals).toHaveBeenCalledWith(expect.anything(), { today: '2026-10-20', monthStart: '2026-10-01' });
  });

  it('returns zeros, never an error, for an empty database', async () => {
    seedEmptyModels();
    const stats = await service.getGlobalStats({}, ADMIN);

    expect(stats.bookings).toEqual({ total: 0, en_attente: 0, en_cours: 0, cloture: 0, retard: 0, conteneurs_restants: 0, conteneurs_en_retard: 0, crees_periode: 0 });
    expect(stats.containers).toEqual({
      total: 0,
      par_type: { '40HC': 0, '40FT': 0, '20FT': 0, '10FT': 0 },
      par_etat: { PLEIN: 0, VIDE: 0 },
      par_statut: { en_attente: 0, en_cours: 0, traite: 0 },
      traites: 0,
      non_traites: 0,
      traites_periode: 0,
    });
    expect(stats.vehicles).toEqual({
      total: 0,
      par_type: { TRACTEUR_SEMI: 0, PORTEUR: 0 },
      par_statut: { disponible: 0, en_mission: 0, maintenance: 0 },
    });
    expect(stats.fuel).toEqual({ ravitaillements: 0, total_litres: 0, total_montant: 0, cout_moyen_litre: 0 });
    expect(stats.sales).toEqual({ total_ventes: 0, ca_periode: 0, ca_jour: 0, ca_mois: 0 });
    expect(stats.cash).toEqual({ solde_actuel: 0, total_in: 0, total_out: 0 });
    expect(JSON.stringify(stats)).not.toMatch(/null|NaN|Infinity/);
  });

  it('shows the blocks each role may read, and only those', async () => {
    const supervisor = await service.getGlobalStats({}, SUPERVISOR);
    expect(Object.keys(supervisor)).toEqual(
      expect.arrayContaining(['bookings', 'containers', 'clients', 'vehicles', 'drivers', 'fuel', 'sales', 'cash'])
    );

    const viewer = await service.getGlobalStats({}, VIEWER);
    expect(viewer.cash).toBeDefined();

    // La caisse n'est pas lisible par l'operator : le bloc n'est même pas calculé.
    cashModel.getBalance.mockClear();
    dashboardModel.cashTotals.mockClear();
    service.clearCache();
    const operator = await service.getGlobalStats({}, OPERATOR);
    expect(operator.cash).toBeUndefined();
    expect(operator.sales).toBeDefined();
    expect(cashModel.getBalance).not.toHaveBeenCalled();
    expect(dashboardModel.cashTotals).not.toHaveBeenCalled();
  });

  it('shows nothing without an active account (deny by default)', async () => {
    for (const user of [undefined, null, { role: 'admin', is_active: false }, { role: 'inconnu', is_active: true }]) {
      const stats = await service.getGlobalStats({}, user);
      expect(Object.keys(stats).sort()).toEqual(['currency', 'last_updated', 'period']);
    }
    expect(dashboardModel.fuelTotals).not.toHaveBeenCalled();
    expect(bookingModel.getListStats).not.toHaveBeenCalled();
  });

  it('rejects an invalid period before any query', async () => {
    await expect(service.getGlobalStats({ date_from: 'demain' }, ADMIN)).rejects.toMatchObject({ status: 400 });
    expect(bookingModel.getListStats).not.toHaveBeenCalled();
  });

  describe('cache', () => {
    it('serves the second call from memory', async () => {
      const first = await service.getGlobalStats({}, ADMIN);
      jest.setSystemTime(new Date(NOW.getTime() + 60 * 1000));
      const second = await service.getGlobalStats({}, ADMIN);

      expect(second).toEqual(first);
      expect(bookingModel.getListStats).toHaveBeenCalledTimes(1);
      expect(dashboardModel.fuelTotals).toHaveBeenCalledTimes(1);
      // last_updated est l'heure du calcul, pas celle de la requête.
      expect(second.last_updated).toBe(NOW.toISOString());
    });

    it('recomputes after 5 minutes', async () => {
      await service.getGlobalStats({}, ADMIN);
      jest.setSystemTime(new Date(NOW.getTime() + 5 * 60 * 1000));
      const later = await service.getGlobalStats({}, ADMIN);

      expect(bookingModel.getListStats).toHaveBeenCalledTimes(2);
      expect(later.last_updated).toBe('2026-10-19T10:05:00.000Z');
    });

    it('keeps one entry per period, and shares what does not depend on the period', async () => {
      await service.getGlobalStats({}, ADMIN);
      await service.getGlobalStats({ date_from: '2026-10-01', date_to: '2026-10-10' }, ADMIN);

      expect(dashboardModel.fuelTotals).toHaveBeenCalledTimes(2);
      // Clients, véhicules et chauffeurs sont des états du moment : un seul calcul.
      expect(clientModel.getListStats).toHaveBeenCalledTimes(1);
      expect(dashboardModel.vehicleBreakdown).toHaveBeenCalledTimes(1);
      expect(driverModel.getStats).toHaveBeenCalledTimes(1);
    });

    it('never mixes the blocks of one role into the answer of another', async () => {
      await service.getGlobalStats({}, ADMIN);
      const operator = await service.getGlobalStats({}, OPERATOR);
      expect(operator.cash).toBeUndefined();
    });

    it('does not cache a failure', async () => {
      dashboardModel.fuelTotals.mockRejectedValueOnce(new Error('connexion perdue'));
      await expect(service.getGlobalStats({}, ADMIN)).rejects.toThrow('connexion perdue');

      const stats = await service.getGlobalStats({}, ADMIN);
      expect(stats.fuel.total_litres).toBe(470.5);
    });

    it('returns copies: changing an answer does not change the next one', async () => {
      const first = await service.getGlobalStats({}, ADMIN);
      first.bookings.total = 0;
      const second = await service.getGlobalStats({}, ADMIN);
      expect(second.bookings.total).toBe(114);
    });
  });
});

// ---------------------------------------------------------------------------
// getChartsData
// ---------------------------------------------------------------------------

describe('getChartsData', () => {
  it('builds a Chart.js series with a point per day, zeros included', async () => {
    const charts = await service.getChartsData({}, ADMIN);
    const expectedDays = days('2026-09-20', '2026-10-19');

    expect(charts.period).toEqual(DEFAULT_PERIOD);
    expect(charts.last_updated).toBe(NOW.toISOString());
    expect(charts.ca_evolution_30j.labels).toEqual(expectedDays);
    expect(charts.ca_evolution_30j.labels).toHaveLength(30);
    expect(charts.ca_evolution_30j.unit).toBe('XAF');
    const [dataset] = charts.ca_evolution_30j.datasets;
    expect(dataset.data).toHaveLength(30);
    expect(dataset.data.slice(-2)).toEqual([150000, 300000]);
    expect(dataset.data.slice(0, 28).every((value) => value === 0)).toBe(true);
  });

  it('draws IN and OUT movements on the same days axis', async () => {
    const { mouvements_in_out_30j: chart } = await service.getChartsData({}, ADMIN);

    expect(chart.labels).toHaveLength(30);
    expect(chart.datasets.map((dataset) => dataset.label)).toEqual(['IN', 'OUT']);
    expect(chart.datasets[0].data.slice(-2)).toEqual([5, 2]);
    expect(chart.datasets[1].data.slice(-2)).toEqual([0, 1]);
    expect(chart.datasets.every((dataset) => dataset.data.length === 30)).toBe(true);
    expect(chart.unit).toBe('count');
  });

  it('ignores points outside the period', async () => {
    dashboardModel.salesByDay.mockResolvedValue([{ day: '2026-01-01', amount: 999 }]);
    const { ca_evolution_30j: chart } = await service.getChartsData({}, ADMIN);
    expect(chart.datasets[0].data.every((value) => value === 0)).toBe(true);
  });

  it('follows a chosen period', async () => {
    const { ca_evolution_30j: chart } = await service.getChartsData({ date_from: '2026-10-17', date_to: '2026-10-19' }, ADMIN);
    expect(chart.labels).toEqual(['2026-10-17', '2026-10-18', '2026-10-19']);
    expect(chart.datasets[0].data).toEqual([0, 150000, 300000]);
  });

  it('shows containers by type and by state, in the order of the business constants', async () => {
    const charts = await service.getChartsData({}, ADMIN);

    expect(charts.containers_par_type).toEqual({ labels: ['40HC', '40FT', '20FT', '10FT'], datasets: [{ data: [0, 143, 16, 54] }], unit: 'count' });
    expect(charts.containers_par_etat).toEqual({ labels: ['PLEIN', 'VIDE'], datasets: [{ data: [197, 16] }], unit: 'count' });
    // Les deux graphiques viennent d'une seule lecture.
    expect(dashboardModel.containerBreakdown).toHaveBeenCalledTimes(1);
  });

  it('ranks clients, vehicles and fuel consumers with fixed limits', async () => {
    const charts = await service.getChartsData({}, ADMIN);

    expect(charts.top5_clients_ca).toEqual({ labels: ['SOBRO TRANSIT', 'AFRICA FREIGHT'], datasets: [{ data: [900000, 300000] }], unit: 'XAF' });
    expect(charts.top5_vehicles_missions).toEqual({ labels: ['TRSRLT0018'], datasets: [{ data: [9] }], unit: 'count' });
    expect(charts.consommation_carburant_par_vehicle).toEqual({ labels: ['TRSRLT0018'], datasets: [{ data: [260.5] }], unit: 'L' });
    expect(dashboardModel.topClientsByRevenue).toHaveBeenCalledWith({ date_from: '2026-09-20', date_to: '2026-10-19' }, 5);
    expect(dashboardModel.topVehiclesByMissions).toHaveBeenCalledWith({ date_from: '2026-09-20', date_to: '2026-10-19' }, 5);
    expect(dashboardModel.fuelByVehicle).toHaveBeenCalledWith({ date_from: '2026-09-20', date_to: '2026-10-19' }, 10);
  });

  it('returns empty but well-formed charts for an empty period', async () => {
    seedEmptyModels();
    const charts = await service.getChartsData({}, ADMIN);

    expect(charts.top5_clients_ca).toEqual({ labels: [], datasets: [{ data: [] }], unit: 'XAF' });
    expect(charts.top5_vehicles_missions).toEqual({ labels: [], datasets: [{ data: [] }], unit: 'count' });
    expect(charts.consommation_carburant_par_vehicle).toEqual({ labels: [], datasets: [{ data: [] }], unit: 'L' });
    expect(charts.containers_par_type.datasets[0].data).toEqual([0, 0, 0, 0]);
    expect(charts.ca_evolution_30j.datasets[0].data.every((value) => value === 0)).toBe(true);
    expect(charts.mouvements_in_out_30j.datasets[1].data.every((value) => value === 0)).toBe(true);
  });

  it('only draws the charts the role may read', async () => {
    const operator = await service.getChartsData({}, OPERATOR);
    expect(Object.keys(operator).sort()).toEqual(
      [
        'ca_evolution_30j',
        'consommation_carburant_par_vehicle',
        'containers_par_etat',
        'containers_par_type',
        'currency',
        'last_updated',
        'mouvements_in_out_30j',
        'period',
        'top5_clients_ca',
        'top5_vehicles_missions',
      ].sort()
    );

    expect(await service.getChartsData({}, undefined)).toEqual({
      currency: 'XAF',
      last_updated: expect.any(String),
      period: DEFAULT_PERIOD,
    });
  });

  it('caches per period', async () => {
    await service.getChartsData({}, ADMIN);
    await service.getChartsData({}, VIEWER);
    expect(dashboardModel.salesByDay).toHaveBeenCalledTimes(1);

    await service.getChartsData({ date_from: '2026-10-01', date_to: '2026-10-10' }, ADMIN);
    expect(dashboardModel.salesByDay).toHaveBeenCalledTimes(2);
    // Les conteneurs sont un état du moment : indépendants de la période.
    expect(dashboardModel.containerBreakdown).toHaveBeenCalledTimes(1);
  });

  it('rejects an invalid period', async () => {
    await expect(service.getChartsData({ date_to: '2026-13-01' }, ADMIN)).rejects.toMatchObject({ status: 400 });
  });
});

// ---------------------------------------------------------------------------
// getAlerts
// ---------------------------------------------------------------------------

describe('getAlerts', () => {
  it('lists every active alert with the fields of the contract', async () => {
    const alerts = await service.getAlerts(ADMIN);

    expect(alerts.last_updated).toBe(NOW.toISOString());
    expect(alerts.as_of).toBe('2026-10-19');

    expect(alerts.bookings_en_retard).toEqual([
      { id: 9, booking_number: 'BK-9', days_late: 10, remaining: 4, client_name: 'SOBRO TRANSIT' },
      { id: 10, booking_number: 'BK-10', days_late: 1, remaining: 1, client_name: null },
    ]);
    // Seuls les champs utiles : jamais le téléphone du chauffeur.
    expect(alerts.permis_expires).toEqual([{ id: 3, first_name: 'Awa', last_name: 'Ndiaye', permit_expiry: '2026-10-09', days_overdue: 10 }]);
    expect(alerts.permis_expirant_30j).toEqual([{ id: 4, first_name: 'Paul', last_name: 'Mbarga', permit_expiry: '2026-10-24', days_left: 5 }]);
    expect(driverModel.getExpiringPermits).toHaveBeenCalledWith(30);

    expect(alerts.anomalies_carburant).toEqual([
      {
        id: 31,
        vehicle_plate: 'TRSRLT0018',
        anomaly_type: 'consommation_elevee',
        anomaly_types: ['consommation_elevee', 'prix_litre_eleve'],
        transaction_date: '2026-10-17',
      },
    ]);
    expect(fuelModel.detectAnomalies).toHaveBeenCalledWith(null, { date_from: '2026-09-20', date_to: '2026-10-19', page: 1, limit: 50 });

    expect(alerts.stock_containers_critique).toEqual([{ type: '40FT', count: 140, threshold: 100 }]);
  });

  it('flags vehicles in maintenance for 7 days or more, longest first, counted in Douala days', async () => {
    const { vehicles_maintenance_7j: list } = await service.getAlerts(ADMIN);

    // 12 : depuis le 08/10 (11 jours) ; 14 : 30/09 23 h 30 UTC = 01/10 à Douala (18 jours) ;
    // 13 : depuis le 14/10 (5 jours) → pas encore signalé.
    expect(list).toEqual([
      { id: 14, plate_number: 'RMSROU0013', days_in_maintenance: 18 },
      { id: 12, plate_number: 'CMSRNO0017', days_in_maintenance: 11 },
    ]);
  });

  it('reports exactly 7 days, not 6', async () => {
    dashboardModel.vehiclesInMaintenance.mockResolvedValue([
      { id: 1, plate_number: 'A', maintenance_since: new Date('2026-10-12T08:00:00.000Z') },
      { id: 2, plate_number: 'B', maintenance_since: new Date('2026-10-13T08:00:00.000Z') },
    ]);
    const { vehicles_maintenance_7j: list } = await service.getAlerts(ADMIN);
    expect(list.map((item) => item.id)).toEqual([1]);
  });

  it('counts every alert, even when the lists are cut', async () => {
    const late = Array.from({ length: 80 }, (_, index) => ({
      id: index + 1,
      booking_number: `BK-${index + 1}`,
      end_date: '2026-10-01',
      client_name: null,
      remaining: 1,
    }));
    bookingModel.findLate.mockResolvedValue(late);
    bookingModel.getListStats.mockResolvedValue({ total: 90, by_status: { en_cours: 5, retard: 85, cloture: 0 }, remaining_containers: 0, late_containers: 0 });
    fuelModel.detectAnomalies.mockResolvedValue({ data: [], pagination: { page: 1, limit: 50, total: 120, totalPages: 3 } });

    const alerts = await service.getAlerts(ADMIN);

    expect(alerts.bookings_en_retard).toHaveLength(50);
    expect(alerts.counts.bookings_en_retard).toBe(85);
    expect(alerts.counts.anomalies_carburant).toBe(120);
    expect(alerts.counts).toEqual({
      bookings_en_retard: 85,
      permis_expires: 1,
      permis_expirant_30j: 1,
      vehicles_maintenance_7j: 2,
      anomalies_carburant: 120,
      stock_containers_critique: 1,
    });
    expect(alerts.total).toBe(85 + 1 + 1 + 2 + 120 + 1);
  });

  it('is empty, not an error, when nothing is wrong', async () => {
    seedEmptyModels();
    const alerts = await service.getAlerts(ADMIN);

    expect(alerts.bookings_en_retard).toEqual([]);
    expect(alerts.permis_expires).toEqual([]);
    expect(alerts.permis_expirant_30j).toEqual([]);
    expect(alerts.vehicles_maintenance_7j).toEqual([]);
    expect(alerts.anomalies_carburant).toEqual([]);
    expect(alerts.stock_containers_critique).toEqual([]);
    expect(alerts.total).toBe(0);
  });

  it('keeps the stock at the threshold quiet: critical means above it', async () => {
    dashboardModel.pendingContainersByType.mockResolvedValue([
      { type: '40FT', count: 100 },
      { type: '20FT', count: 101 },
    ]);
    const { stock_containers_critique: stock } = await service.getAlerts(ADMIN);
    expect(stock).toEqual([{ type: '20FT', count: 101, threshold: 100 }]);
  });

  it('orders critical stocks by size, then by type', async () => {
    dashboardModel.pendingContainersByType.mockResolvedValue([
      { type: '40FT', count: 120 },
      { type: '10FT', count: 120 },
      { type: '20FT', count: 130 },
    ]);
    const { stock_containers_critique: stock } = await service.getAlerts(ADMIN);
    expect(stock.map((row) => row.type)).toEqual(['20FT', '10FT', '40FT']);
  });

  it('ignores a container type that has no threshold', async () => {
    dashboardModel.pendingContainersByType.mockResolvedValue([{ type: 'INCONNU', count: 5000 }]);
    const { stock_containers_critique: stock } = await service.getAlerts(ADMIN);
    expect(stock).toEqual([]);
  });

  it('hides fraud detection from those who may not see it (fuel:anomalies)', async () => {
    const supervisor = await service.getAlerts(SUPERVISOR);
    expect(supervisor.anomalies_carburant).toHaveLength(1);

    service.clearCache();
    fuelModel.detectAnomalies.mockClear();
    const operator = await service.getAlerts(OPERATOR);
    expect(operator.anomalies_carburant).toBeUndefined();
    expect(operator.counts.anomalies_carburant).toBeUndefined();
    expect(operator.bookings_en_retard).toBeDefined();
    expect(fuelModel.detectAnomalies).not.toHaveBeenCalled();
  });

  it('shows nothing without an active account', async () => {
    const alerts = await service.getAlerts(undefined);
    expect(alerts).toEqual({ as_of: '2026-10-19', last_updated: expect.any(String), counts: {}, total: 0 });
    expect(bookingModel.findLate).not.toHaveBeenCalled();
  });

  it('caches for 5 minutes and rolls over at midnight (Douala)', async () => {
    await service.getAlerts(ADMIN);
    await service.getAlerts(VIEWER);
    expect(bookingModel.findLate).toHaveBeenCalledTimes(1);

    jest.setSystemTime(new Date('2026-10-19T23:01:00.000Z')); // 00:01 le 20 à Douala
    const next = await service.getAlerts(ADMIN);
    expect(bookingModel.findLate).toHaveBeenCalledTimes(2);
    expect(next.as_of).toBe('2026-10-20');
  });
});

// ---------------------------------------------------------------------------
// getRecentActivity
// ---------------------------------------------------------------------------

describe('getRecentActivity', () => {
  it('lists the latest processed containers, refuelings and bookings', async () => {
    const activity = await service.getRecentActivity(ADMIN);

    expect(activity.last_updated).toBe(NOW.toISOString());
    expect(activity.derniers_containers_traites).toEqual([
      { id: 501, container_number: 'MSKU1234567', updated_at: '2026-10-18T10:00:00.000Z', processed_at: '2026-10-18T09:00:00.000Z' },
    ]);
    expect(activity.derniers_ravitaillements).toEqual([{ id: 31, vehicle_plate: 'TRSRLT0018', amount: 215800, transaction_date: '2026-10-17' }]);
    expect(activity.derniers_bookings).toEqual([{ id: 103, booking_number: 'BK-103', created_at: '2026-10-17T23:37:18.285Z' }]);
    expect(dashboardModel.recentProcessedContainers).toHaveBeenCalledWith(10);
    expect(dashboardModel.recentFuel).toHaveBeenCalledWith(10);
    expect(dashboardModel.recentBookings).toHaveBeenCalledWith(10);
  });

  it('returns empty lists for an empty database', async () => {
    seedEmptyModels();
    const activity = await service.getRecentActivity(ADMIN);
    expect(activity.derniers_containers_traites).toEqual([]);
    expect(activity.derniers_ravitaillements).toEqual([]);
    expect(activity.derniers_bookings).toEqual([]);
  });

  it('serves every role, each seeing only what it may read, and nothing without an account', async () => {
    expect(Object.keys(await service.getRecentActivity(OPERATOR))).toEqual(
      expect.arrayContaining(['derniers_containers_traites', 'derniers_ravitaillements', 'derniers_bookings'])
    );
    expect(await service.getRecentActivity(undefined)).toEqual({ last_updated: expect.any(String) });
  });

  it('caches for 5 minutes', async () => {
    await service.getRecentActivity(ADMIN);
    await service.getRecentActivity(VIEWER);
    expect(dashboardModel.recentBookings).toHaveBeenCalledTimes(1);

    jest.setSystemTime(new Date(NOW.getTime() + 5 * 60 * 1000));
    await service.getRecentActivity(ADMIN);
    expect(dashboardModel.recentBookings).toHaveBeenCalledTimes(2);
  });
});

describe('contract with the permission constants', () => {
  const constants = require('../../constants/dashboard');
  const { PERMISSIONS } = require('../../config/permissions');

  it('only names permissions that exist', () => {
    const all = [
      ...Object.values(constants.STATS_PERMISSIONS),
      ...Object.values(constants.CHART_PERMISSIONS),
      ...Object.values(constants.ALERT_PERMISSIONS),
      ...Object.values(constants.ACTIVITY_PERMISSIONS),
    ];
    all.forEach((permission) => expect(PERMISSIONS).toHaveProperty([permission]));
  });

  it('has one threshold per container type', () => {
    const { CONTAINER_TYPES } = require('../../constants/containers');
    expect(Object.keys(constants.STOCK_ALERT_THRESHOLDS).sort()).toEqual([...CONTAINER_TYPES].sort());
  });
});
