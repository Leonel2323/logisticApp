jest.mock('../../config/db', () => jest.fn());
jest.mock('../../models/containerModel');
jest.mock('../../models/containerMovementModel');
jest.mock('../../models/exitDocumentModel');

const containerModel = require('../../models/containerModel');
const movementModel = require('../../models/containerMovementModel');
const exitDocuments = require('../../models/exitDocumentModel');
const service = require('../containerHistoryService');

const NOW = new Date('2026-10-20T12:00:00Z');
const move = (id, type, at, extra = {}) => ({
  id,
  seq: id,
  movement_type: type,
  movement_datetime: at,
  cancelled_at: null,
  cancelled_by_full_name: null,
  cancel_reason: null,
  source: 'app',
  user_full_name: 'Alice Admin',
  vehicle_plate: null,
  driver_name: null,
  created_at: at,
  ...extra,
});

// Le plus récent d'abord, comme la fiche : arrivée, sortie, retour, nouvelle sortie annulée.
const MOVEMENTS = [
  move(4, 'OUT', '2026-10-19T08:00:00Z', { cancelled_at: '2026-10-19T09:00:00Z', cancelled_by_full_name: 'Bruno Sup', cancel_reason: 'Erreur de saisie' }),
  move(3, 'IN', '2026-10-15T08:00:00Z'),
  move(2, 'OUT', '2026-10-12T08:00:00Z', { vehicle_plate: 'TRSRLT0018', driver_name: 'Jean Mbarga' }),
  move(1, 'IN', '2026-10-10T08:00:00Z'),
];
const CONTAINER = {
  id: 5,
  container_number: 'MSCU1234567',
  type: '40HC',
  state: 'PLEIN',
  category: 'reefer',
  merchandise: 'Bananes',
  status: 'en_cours',
  is_processed: false,
  last_movement_type: 'IN',
  booking: { id: 10, booking_number: 'LT1400002', shipping_company: 'MAERSK' },
  client: { id: 3, name: 'SOCAMAR', code: 'CLI3', phone: '+237699000111' },
  consignee: null,
  movements: MOVEMENTS,
  dwell: { started_at: '2026-10-10T08:00:00Z', ended_at: null, minutes: 14400, state: 'on_yard', reconstructed: false },
};
const SLIP = {
  id: 9,
  movement_id: 2,
  document_number: 'BS-2026-000012',
  destination_type: 'client',
  destination_name: 'CAMRAIL',
  destination_address: null,
  reason: 'livraison',
  reason_note: null,
  vessel_name: null,
  voyage_number: null,
  seal_number: 'CM123456',
  notes: 'RAS',
  processed: false,
  issued_at: '2026-10-12T08:00:00Z',
  cancelled_at: null,
  cancel_reason: null,
  snapshot: {
    vehicle: { id: 7, plate_number: 'TRSRLT0018', trailer_plate_number: 'SRCE0122', type: 'TRACTEUR_SEMI' },
    driver: { id: 12, name: 'Jean Mbarga', phone: '+237699001122', permit_number: 'CM-PL-1' },
    issuer: { id: 1, name: 'Alice Admin' },
  },
};

beforeEach(() => {
  jest.resetAllMocks();
  containerModel.findById.mockResolvedValue(CONTAINER);
  movementModel.findParties.mockResolvedValue({ vehicle: null, driver: null });
  movementModel.findMission.mockResolvedValue(null);
  exitDocuments.findByMovementId.mockResolvedValue(null);
  exitDocuments.listByContainer.mockResolvedValue([]);
});

describe('movementReport — l’action « Voir » d’un mouvement', () => {
  it('returns null for an unknown container, 404 for a movement of another container', async () => {
    containerModel.findById.mockResolvedValue(null);
    await expect(service.movementReport(99, 1, { now: NOW })).resolves.toBeNull();

    containerModel.findById.mockResolvedValue(CONTAINER);
    await expect(service.movementReport(5, 77, { now: NOW })).rejects.toMatchObject({ status: 404, message: 'Mouvement introuvable.' });
  });

  it('describes the arrival: who recorded it, how long the container stayed before leaving', async () => {
    const report = await service.movementReport(5, 1, { now: NOW });

    expect(report.movement).toMatchObject({ id: 1, kind: 'arrival', movement_type: 'IN', user_full_name: 'Alice Admin', source: 'app' });
    expect(report.span).toEqual({ kind: 'yard', from: '2026-10-10T08:00:00Z', to: '2026-10-12T08:00:00Z', minutes: 2880, outcome: 'left' });
    expect(report.previous).toBeNull();
    expect(report.next).toEqual({ id: 2, movement_type: 'OUT', movement_datetime: '2026-10-12T08:00:00Z' });
    expect(report.container).toEqual({ id: 5, container_number: 'MSCU1234567', type: '40HC', state: 'PLEIN', category: 'reefer', status: 'en_cours', is_processed: false });
    expect(report.dwell).toEqual(CONTAINER.dwell);
    expect(report.exit_document).toBeNull();
    expect(movementModel.findMission).not.toHaveBeenCalled();
  });

  it('describes an exit with its slip, the frozen vehicle and driver, the mission and the time outside', async () => {
    exitDocuments.findByMovementId.mockResolvedValue(SLIP);
    movementModel.findMission.mockResolvedValue({ id: 4, started_at: '2026-10-12T08:00:00Z', ended_at: '2026-10-15T08:00:00Z', state: 'ended', ended_by_full_name: 'Alice Admin' });
    movementModel.findParties.mockResolvedValue({ vehicle: { id: 7, plate_number: 'NOUVELLE' }, driver: { id: 12, name: 'Jean M.' } });

    const report = await service.movementReport(5, 2, { now: NOW });

    expect(report.movement.kind).toBe('exit');
    expect(report.vehicle).toEqual(SLIP.snapshot.vehicle);
    expect(report.driver).toEqual(SLIP.snapshot.driver);
    expect(report.mission).toMatchObject({ id: 4, state: 'ended' });
    expect(report.exit_document).toMatchObject({ id: 9, document_number: 'BS-2026-000012', seal_number: 'CM123456', notes: 'RAS', issued_by_name: 'Alice Admin' });
    expect(report.exit_document).not.toHaveProperty('snapshot');
    expect(report.span).toEqual({ kind: 'outside', from: '2026-10-12T08:00:00Z', to: '2026-10-15T08:00:00Z', minutes: 4320, outcome: 'returned' });
    expect(exitDocuments.findByMovementId).toHaveBeenCalledWith(2);
  });

  it('uses the live vehicle and driver when there is no slip (historical exit)', async () => {
    movementModel.findParties.mockResolvedValue({ vehicle: { id: 7, plate_number: 'TRSRLT0018' }, driver: null });
    const report = await service.movementReport(5, 2, { now: NOW });
    expect(report.vehicle).toEqual({ id: 7, plate_number: 'TRSRLT0018' });
    expect(movementModel.findParties).toHaveBeenCalledWith(2);
  });

  it('calls a later arrival a return, still running while the container is on the yard', async () => {
    const report = await service.movementReport(5, 3, { now: NOW });
    expect(report.movement.kind).toBe('return');
    expect(report.previous).toEqual({ id: 2, movement_type: 'OUT', movement_datetime: '2026-10-12T08:00:00Z' });
    // La sortie suivante est annulée : elle ne compte pas.
    expect(report.next).toBeNull();
    expect(report.span).toEqual({ kind: 'yard', from: '2026-10-15T08:00:00Z', to: null, minutes: 7440, outcome: 'on_yard' });
  });

  it('shows the cancellation of a cancelled movement, without any duration', async () => {
    const report = await service.movementReport(5, 4, { now: NOW });
    expect(report.movement).toMatchObject({ cancelled_at: '2026-10-19T09:00:00Z', cancelled_by_full_name: 'Bruno Sup', cancel_reason: 'Erreur de saisie' });
    expect(report.span).toBeNull();
    expect(report.previous).toBeNull();
    expect(report.next).toBeNull();
  });

  it('marks the last exit of a processed container as final (no duration outside)', async () => {
    containerModel.findById.mockResolvedValue({ ...CONTAINER, is_processed: true, status: 'traite', movements: [move(2, 'OUT', '2026-10-12T08:00:00Z'), move(1, 'IN', '2026-10-10T08:00:00Z')] });
    const report = await service.movementReport(5, 2, { now: NOW });
    expect(report.span).toEqual({ kind: 'outside', from: '2026-10-12T08:00:00Z', to: null, minutes: null, outcome: 'final' });
  });

  it('keeps counting the time outside of an exit not yet processed', async () => {
    containerModel.findById.mockResolvedValue({ ...CONTAINER, movements: [move(2, 'OUT', '2026-10-19T12:00:00Z'), move(1, 'IN', '2026-10-10T08:00:00Z')] });
    const report = await service.movementReport(5, 2, { now: NOW });
    expect(report.span).toEqual({ kind: 'outside', from: '2026-10-19T12:00:00Z', to: null, minutes: 1440, outcome: 'outside' });
  });

  it('accepts the ids as text (URL parameters)', async () => {
    await expect(service.movementReport('5', '1', { now: NOW })).resolves.toMatchObject({ movement: { id: 1 } });
  });
});

describe('containerHistory — historique complet (PDF)', () => {
  it('lists every movement from the oldest, each exit with its slip, and counts what happened', async () => {
    exitDocuments.listByContainer.mockResolvedValue([SLIP, { ...SLIP, id: 10, movement_id: 4, document_number: 'BS-2026-000020', cancelled_at: '2026-10-19T09:00:00Z' }]);

    const history = await service.containerHistory(5, { now: NOW });

    expect(history.container).toBe(CONTAINER);
    expect(history.movements.map((movement) => [movement.id, movement.kind])).toEqual([
      [1, 'arrival'],
      [2, 'exit'],
      [3, 'return'],
      [4, 'exit'],
    ]);
    expect(history.movements[1].exit_document).toMatchObject({ document_number: 'BS-2026-000012' });
    expect(history.movements[0].exit_document).toBeNull();
    expect(history.summary).toEqual({ movements: 4, exits: 1, returns: 1, cancelled: 1, slips: 2, cancelled_slips: 1 });
    expect(history.dwell).toEqual(CONTAINER.dwell);
    expect(history.generated_at).toBe(NOW.toISOString());
  });

  it('returns null for an unknown container', async () => {
    containerModel.findById.mockResolvedValue(null);
    await expect(service.containerHistory(99, { now: NOW })).resolves.toBeNull();
    expect(exitDocuments.listByContainer).not.toHaveBeenCalled();
  });
});
