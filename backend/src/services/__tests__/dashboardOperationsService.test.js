// Pilotage opérationnel : définitions des KPI, comparaison avec la période précédente, séries,
// alertes classées, droits par bloc, cache et tolérance aux pannes d'un bloc.
// Les modèles sont simulés (leurs requêtes sont testées dans dashboardOperationsModel.test.js et
// recoupées en lecture seule sur la base) ; l'horloge est figée au 24/10/2026 à 11 h à Douala.
jest.mock('../../models/dashboardOperationsModel', () => ({
  movementTotals: jest.fn(),
  movementSeries: jest.fn(),
  countBookingsClosed: jest.fn(),
  yardBreakdown: jest.fn(),
  oldestOnYard: jest.fn(),
  exitDwell: jest.fn(),
  countActiveClients: jest.fn(),
  topClients: jest.fn(),
  dueSoonBookings: jest.fn(),
  undatedBookings: jest.fn(),
  overAttachedBookings: jest.fn(),
  pendingExits: jest.fn(),
  containersWithoutClient: jest.fn(),
  recentMovements: jest.fn(),
  recentBookings: jest.fn(),
}));
jest.mock('../../models/dashboardModel', () => ({ countBookingsCreated: jest.fn(), containerBreakdown: jest.fn() }));
jest.mock('../../models/bookingModel', () => ({ getListStats: jest.fn(), findLate: jest.fn() }));
jest.mock('../../models/clientModel', () => ({ getListStats: jest.fn() }));

const model = require('../../models/dashboardOperationsModel');
const dashboardModel = require('../../models/dashboardModel');
const bookingModel = require('../../models/bookingModel');
const clientModel = require('../../models/clientModel');
const service = require('../dashboardOperationsService');
const { clearCache } = require('../dashboardBlocks');

const NOW = new Date('2026-10-24T10:00:00.000Z');
const ADMIN = { id: 1, role: 'admin', is_active: true };
const OPERATOR = { id: 3, role: 'operator', is_active: true };
const VIEWER = { id: 4, role: 'viewer', is_active: true };

const PERIOD = { date_from: '2026-09-25', date_to: '2026-10-24', days: 30 };
const PREVIOUS = { date_from: '2026-08-26', date_to: '2026-09-24', days: 30 };
const bounds = ({ date_from, date_to }) => ({ date_from, date_to });

function seedModels() {
  bookingModel.getListStats.mockResolvedValue({
    total: 115,
    by_status: { en_attente: 40, en_cours: 20, retard: 47, cloture: 8 },
    remaining_containers: 330,
    late_containers: 120,
  });
  bookingModel.findLate.mockResolvedValue([
    { id: 9, booking_number: 'BK-9', end_date: '2026-10-14', client_name: 'ALPHA', remaining: 4 },
    { id: 10, booking_number: 'BK-10', end_date: '2026-10-23', client_name: null, remaining: 1 },
  ]);
  clientModel.getListStats.mockResolvedValue({ total: 52, by_type: {} });
  dashboardModel.countBookingsCreated.mockImplementation(async ({ date_from }) => (date_from === PERIOD.date_from ? 12 : 8));
  dashboardModel.containerBreakdown.mockResolvedValue([
    { type: '40FT', state: 'PLEIN', status: 'en_attente', is_processed: false, count: 300 },
    { type: '20FT', state: 'VIDE', status: 'traite', is_processed: true, count: 194 },
    { type: '20FT', state: 'PLEIN', status: 'en_cours', is_processed: false, count: 2 },
  ]);
  model.countBookingsClosed.mockImplementation(async ({ date_from }) => (date_from === PERIOD.date_from ? 2 : 0));
  model.movementTotals.mockImplementation(async ({ date_from }) =>
    date_from === PERIOD.date_from ? { entrees: 192, sorties: 12, annulations: 3 } : { entrees: 40, sorties: 15, annulations: 0 }
  );
  model.movementSeries.mockResolvedValue([
    { bucket: '2026-09-25', movement_type: 'IN', count: 2 },
    { bucket: '2026-10-24', movement_type: 'OUT', count: 1 },
  ]);
  model.exitDwell.mockResolvedValue({ count: 12, avg_minutes: 31762, median_minutes: 8253, reconstructed: 12 });
  model.yardBreakdown.mockResolvedValue([
    { type: '40FT', state: 'PLEIN', count: 3, total_days: 30, max_days: 20.6 },
    { type: '20FT', state: 'VIDE', count: 1, total_days: 2, max_days: 2 },
  ]);
  model.oldestOnYard.mockResolvedValue([
    { id: 4, container_number: 'MSCU1', type: '40FT', state: 'PLEIN', client_id: 2, client_name: 'ALPHA', booking_id: 9, booking_number: 'BK-9', first_in: '2026-10-03T23:30:00.000Z' },
  ]);
  model.countActiveClients.mockImplementation(async ({ date_from }) => (date_from === PERIOD.date_from ? 21 : 18));
  model.topClients.mockResolvedValue([{ id: 3, name: 'ALPHA', type: 'imp_exp', entrees: 4, sorties: 2, sur_parc: 6, bookings_actifs: 2, bookings_retard: 1 }]);
  model.dueSoonBookings.mockResolvedValue({ items: [{ id: 5, booking_number: 'BK-5', client_id: 1, client_name: 'ALPHA', end_date: '2026-10-28', remaining: 6 }], count: 1 });
  model.undatedBookings.mockResolvedValue({ items: [], count: 25 });
  model.overAttachedBookings.mockResolvedValue({ items: [], count: 0 });
  model.pendingExits.mockResolvedValue({ items: [{ id: 7, container_number: 'TRBC1', exited_at: '2026-10-20T09:00:00.000Z' }], count: 1 });
  model.containersWithoutClient.mockResolvedValue({ items: [], count: 4 });
  model.recentMovements.mockResolvedValue([{ id: 205, movement_type: 'OUT' }]);
  model.recentBookings.mockResolvedValue([{ id: 219, booking_number: 'ZUI232323' }]);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: NOW });
  clearCache();
  seedModels();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('getOverview — period', () => {
  it('defaults to the last 30 days and compares with the 30 days just before', async () => {
    const overview = await service.getOverview({}, ADMIN);

    expect(overview.period).toEqual(PERIOD);
    expect(overview.previous_period).toEqual(PREVIOUS);
    expect(overview.as_of).toBe('2026-10-24');
    expect(overview.unavailable).toEqual([]);
    expect(model.movementTotals).toHaveBeenCalledWith(bounds(PERIOD));
    expect(model.movementTotals).toHaveBeenCalledWith(bounds(PREVIOUS));
  });

  it('keeps a chosen period and mirrors its length for the comparison', async () => {
    const overview = await service.getOverview({ date_from: '2026-10-01', date_to: '2026-10-07' }, ADMIN);
    expect(overview.period).toEqual({ date_from: '2026-10-01', date_to: '2026-10-07', days: 7 });
    expect(overview.previous_period).toEqual({ date_from: '2026-09-24', date_to: '2026-09-30', days: 7 });
  });

  it('refuses an invalid period (the service is also a gate)', async () => {
    await expect(service.getOverview({ date_from: '2026-10-08', date_to: '2026-10-01' }, ADMIN)).rejects.toMatchObject({ status: 400 });
  });
});

describe('getOverview — KPIs', () => {
  it('bookings: active = not closed; created and closed compared with the previous period', async () => {
    const { bookings } = await service.getOverview({}, ADMIN);
    expect(bookings).toEqual({
      total: 115,
      actifs: 107,
      par_statut: { en_attente: 40, en_cours: 20, retard: 47, cloture: 8 },
      conteneurs_restants: 330,
      conteneurs_en_retard: 120,
      crees: { current: 12, previous: 8 },
      clotures: { current: 2, previous: 0 },
    });
  });

  it('containers: statuses, yard by type and state, average and longest stay, oldest first', async () => {
    const { containers } = await service.getOverview({}, ADMIN);
    expect(containers.total).toBe(496);
    expect(containers.par_statut).toEqual({ en_attente: 300, en_cours: 2, traite: 194 });
    expect(containers.sur_parc.total).toBe(4);
    expect(containers.sur_parc.par_type['40FT']).toEqual({ PLEIN: 3, VIDE: 0 });
    expect(containers.sur_parc.par_type['20FT']).toEqual({ PLEIN: 0, VIDE: 1 });
    expect(containers.sur_parc.par_type['40HC']).toEqual({ PLEIN: 0, VIDE: 0 });
    // (30 + 2) jours / 4 conteneurs = 8 jours ; le plus long : 20,6 → 20 jours entiers.
    expect(containers.sur_parc.sejour_moyen_jours).toBe(8);
    expect(containers.sur_parc.sejour_max_jours).toBe(20);
    // Arrivé le 04/10 à 00 h 30 heure de Douala : 20 jours civils au 24/10.
    expect(containers.plus_anciens[0]).toMatchObject({ id: 4, container_number: 'MSCU1', days_on_yard: 20 });
  });

  it('an empty yard gives zeros, never a division by zero', async () => {
    model.yardBreakdown.mockResolvedValue([]);
    model.oldestOnYard.mockResolvedValue([]);
    const { containers } = await service.getOverview({}, ADMIN);
    expect(containers.sur_parc).toMatchObject({ total: 0, sejour_moyen_jours: null, sejour_max_jours: null });
    expect(containers.plus_anciens).toEqual([]);
  });

  it('movements: arrivals, exits and cancellations compared; dwell of the exits in days, flagged when reconstructed', async () => {
    const { movements } = await service.getOverview({}, ADMIN);
    expect(movements.entrees).toEqual({ current: 192, previous: 40 });
    expect(movements.sorties).toEqual({ current: 12, previous: 15 });
    expect(movements.annulations).toEqual({ current: 3, previous: 0 });
    expect(movements.sejour_sorties).toEqual({ count: 12, moyenne_jours: 22.1, mediane_jours: 5.7, reconstitues: 12 });
  });

  it('dwell of the exits is null when no container left', async () => {
    model.exitDwell.mockResolvedValue({ count: 0, avg_minutes: null, median_minutes: null, reconstructed: 0 });
    const { movements } = await service.getOverview({}, ADMIN);
    expect(movements.sejour_sorties).toEqual({ count: 0, moyenne_jours: null, mediane_jours: null, reconstitues: 0 });
  });

  it('clients: registered, active compared, most active of the period', async () => {
    const { clients } = await service.getOverview({}, ADMIN);
    expect(clients.total).toBe(52);
    expect(clients.actifs).toEqual({ current: 21, previous: 18 });
    expect(clients.top[0]).toMatchObject({ id: 3, name: 'ALPHA', bookings_retard: 1 });
    expect(model.topClients).toHaveBeenCalledWith(bounds(PERIOD), 5);
  });
});

describe('getOverview — movement series', () => {
  it('one point per day up to two months, zeros on quiet days', async () => {
    const { movements } = await service.getOverview({}, ADMIN);
    const { series } = movements;
    expect(series.unit).toBe('day');
    expect(series.buckets).toHaveLength(30);
    expect(series.buckets[0]).toEqual({ key: '2026-09-25', start: '2026-09-25', end: '2026-09-25' });
    expect(series.entrees[0]).toBe(2);
    expect(series.sorties.at(-1)).toBe(1);
    expect(series.entrees.slice(1).every((value) => value === 0)).toBe(true);
    expect(model.movementSeries).toHaveBeenCalledWith(bounds(PERIOD), 'day');
  });

  it('weekly points (Monday) for a quarter, the first and last weeks clipped to the period', async () => {
    model.movementSeries.mockResolvedValue([{ bucket: '2026-07-27', movement_type: 'IN', count: 5 }]);
    const { movements } = await service.getOverview({ date_from: '2026-07-29', date_to: '2026-10-24' }, ADMIN);
    const { series } = movements;
    expect(series.unit).toBe('week');
    expect(series.buckets[0]).toEqual({ key: '2026-07-27', start: '2026-07-29', end: '2026-08-02' });
    expect(series.buckets.at(-1)).toEqual({ key: '2026-10-19', start: '2026-10-19', end: '2026-10-24' });
    expect(series.entrees[0]).toBe(5);
  });

  it('monthly points beyond six months', async () => {
    const { movements } = await service.getOverview({ date_from: '2025-10-25', date_to: '2026-10-24' }, ADMIN);
    const { series } = movements;
    expect(series.unit).toBe('month');
    expect(series.buckets[0]).toEqual({ key: '2025-10-01', start: '2025-10-25', end: '2025-10-31' });
    expect(series.buckets.at(-1)).toEqual({ key: '2026-10-01', start: '2026-10-01', end: '2026-10-24' });
    expect(series.buckets).toHaveLength(13);
  });
});

describe('getOverview — rights, cache, resilience', () => {
  it('a viewer reads the four sources (all roles may read them today)', async () => {
    const overview = await service.getOverview({}, VIEWER);
    expect(Object.keys(overview)).toEqual(expect.arrayContaining(['bookings', 'containers', 'movements', 'clients']));
  });

  it('an account without rights gets no block at all', async () => {
    const overview = await service.getOverview({}, { id: 9, role: 'inconnu', is_active: true });
    expect(overview).not.toHaveProperty('bookings');
    expect(overview).not.toHaveProperty('containers');
    expect(model.movementTotals).not.toHaveBeenCalled();
  });

  it('serves the cached blocks for 5 minutes, and refresh recomputes them', async () => {
    await service.getOverview({}, ADMIN);
    await service.getOverview({}, OPERATOR);
    expect(model.yardBreakdown).toHaveBeenCalledTimes(1);

    const refreshed = await service.getOverview({}, ADMIN, { fresh: true });
    expect(model.yardBreakdown).toHaveBeenCalledTimes(2);
    expect(refreshed.last_updated).toBe(NOW.toISOString());
  });

  it('never shares a cache entry with the older dashboard blocks of the same name', async () => {
    const { runBlocks, block } = require('../dashboardBlocks');
    await runBlocks([block(['bookings'], { bookings: 'bookings:read' }, { load: async () => ({ bookings: 'ancien' }) })], ADMIN, PERIOD, '2026-10-24');
    const { bookings } = await service.getOverview({}, ADMIN);
    expect(bookings).not.toBe('ancien');
    expect(bookings.total).toBe(115);
  });

  it('a failing block is reported unavailable; the others are still served', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    model.yardBreakdown.mockRejectedValue(new Error('délai dépassé'));

    const overview = await service.getOverview({}, ADMIN);
    expect(overview.containers).toBeNull();
    expect(overview.unavailable).toEqual(['containers']);
    expect(overview.bookings.total).toBe(115);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('getAlerts', () => {
  it('lists the alerts most urgent first, with their real count and a fixed severity', async () => {
    const result = await service.getAlerts(ADMIN);
    expect(result.as_of).toBe('2026-10-24');
    expect(result.alerts.map(({ key, severity }) => [key, severity])).toEqual([
      ['bookings_en_retard', 'critical'],
      ['bookings_echeance_proche', 'high'],
      ['sorties_a_finaliser', 'high'],
      ['bookings_sans_echeance', 'medium'],
      ['bookings_surcharges', 'medium'],
      ['conteneurs_sans_client', 'medium'],
    ]);
    // Le nombre des retards vient du statut calculé de tous les bookings, pas de la liste.
    expect(result.alerts[0].count).toBe(47);
    expect(result.total).toBe(47 + 1 + 1 + 25 + 0 + 4);
  });

  it('dates every item: days late, days left, days since the exit', async () => {
    const { alerts } = await service.getAlerts(ADMIN);
    const byKey = Object.fromEntries(alerts.map((alert) => [alert.key, alert]));
    expect(byKey.bookings_en_retard.items[0]).toEqual({ id: 9, booking_number: 'BK-9', end_date: '2026-10-14', client_name: 'ALPHA', remaining: 4, days_late: 10 });
    expect(byKey.bookings_echeance_proche.items[0]).toMatchObject({ id: 5, days_left: 4 });
    expect(byKey.sorties_a_finaliser.items[0]).toMatchObject({ id: 7, days_since_exit: 4 });
    expect(model.dueSoonBookings).toHaveBeenCalledWith({ today: '2026-10-24', days: 7, limit: 20 });
  });

  it('bounds every list', async () => {
    bookingModel.findLate.mockResolvedValue(
      Array.from({ length: 60 }, (_, index) => ({ id: index, booking_number: `B${index}`, end_date: '2026-10-01', client_name: null, remaining: 1 }))
    );
    const { alerts } = await service.getAlerts(ADMIN);
    expect(alerts[0].items).toHaveLength(20);
  });

  it('a failing source is reported unavailable without hiding the others', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    model.pendingExits.mockRejectedValue(new Error('panne'));
    const result = await service.getAlerts(ADMIN);
    expect(result.unavailable).toEqual(['sorties_a_finaliser']);
    expect(result.alerts.map((alert) => alert.key)).not.toContain('sorties_a_finaliser');
    expect(result.alerts).toHaveLength(5);
    spy.mockRestore();
  });
});

describe('getActivity', () => {
  it('returns the recorded movements and the last bookings', async () => {
    const result = await service.getActivity(ADMIN);
    expect(result.derniers_mouvements).toEqual([{ id: 205, movement_type: 'OUT' }]);
    expect(result.derniers_bookings).toEqual([{ id: 219, booking_number: 'ZUI232323' }]);
    expect(model.recentMovements).toHaveBeenCalledWith(10);
    expect(result.unavailable).toEqual([]);
  });
});
