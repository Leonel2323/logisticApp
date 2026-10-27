jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());
jest.mock('../../models/containerLifecycleModel');
jest.mock('../../models/exitDocumentModel');
jest.mock('../../models/vehicleModel');

const db = require('../../config/db');
const lifecycle = require('../../models/containerLifecycleModel');
const exitDocuments = require('../../models/exitDocumentModel');
const vehicleModel = require('../../models/vehicleModel');
const service = require('../containerExitService');

const ACTOR = { id: 2, full_name: 'Aline Mbarga', email: 'aline@sobro.cm', language: 'fr' };
const INPUT = {
  vehicle_id: 7,
  destination_type: 'client',
  destination_name: 'CAMRAIL Bonabéri',
  reason: 'livraison',
  seal_number: 'P123',
  notes: 'RAS',
  processed: false,
};
const RECORDED = {
  id: 5,
  container_number: 'MSCU1234567',
  type: '40FT',
  state: 'PLEIN',
  category: 'standard',
  merchandise: 'Cacao',
  booking_id: 10,
  client_id: 3,
  consignee_client_id: 4,
  departure_datetime: '2026-10-20T09:30:00.000Z',
  movement_id: 31,
};

beforeEach(() => {
  jest.resetAllMocks();
  lifecycle.recordOut.mockResolvedValue(RECORDED);
  exitDocuments.allocateNumber.mockResolvedValue('BS-2026-000012');
  exitDocuments.insert.mockImplementation(async (_trx, row) => ({ id: 1, ...row }));
  db.fake.when(/from "container_movements" where "id"/, [{ vehicle_id: 7, driver_id: 12 }]);
  db.fake.when(/from "bookings"/, [{ id: 10, booking_number: 'BK-001', shipping_company: 'MSC' }]);
  db.fake.when(/from "clients" where "id" = \$1/, (entry) =>
    entry.bindings[0] === 3
      ? [{ id: 3, code: 'CLI-3', name: 'SOCOPAO', phone: '+237699000111' }]
      : [{ id: 4, code: 'CLI-4', name: 'CAMRAIL', phone: '+237677123456' }]
  );
  db.fake.when(/select \* from "vehicles"/, [{ id: 7, plate_number: 'TRSRLT0018', trailer_plate_number: 'SR1234', type: 'TRACTEUR_SEMI' }]);
  db.fake.when(/from "drivers"/, [{ id: 12, first_name: 'Paul', last_name: 'Ngono', phone: '+237655000222', permit_number: 'P-77' }]);
  db.fake.when(/from "container_movements" where "container_id"/, [{ movement_datetime: '2026-10-01T08:00:00.000Z' }]);
});
afterEach(() => db.fake.reset());

const run = (input = INPUT, options) => db.transaction((trx) => service.exitContainer(ACTOR, 5, input, trx, options));

describe('exitContainer', () => {
  it('records the exit with the vehicle, the driver, the author and the treated answer', async () => {
    await run({ ...INPUT, driver_id: 12, processed: true });

    expect(lifecycle.recordOut).toHaveBeenCalledWith(5, { vehicle_id: 7, driver_id: 12, user_id: 2, processed: true }, expect.anything());
  });

  it('returns null for an unknown container, without issuing any document', async () => {
    lifecycle.recordOut.mockResolvedValue(null);

    await expect(run()).resolves.toBeNull();
    expect(exitDocuments.allocateNumber).not.toHaveBeenCalled();
    expect(exitDocuments.insert).not.toHaveBeenCalled();
  });

  it('issues the document of the movement with its typed entries, in the same transaction', async () => {
    const { container, document } = await run({
      ...INPUT,
      destination_address: 'Zone portuaire',
      reason: 'export',
      destination_type: 'terminal',
      vessel_name: 'MSC Anna',
      voyage_number: '045E',
      seal_number: 'P123',
      notes: 'Fragile',
      processed: true,
    });

    expect(container.movement_id).toBe(31);
    const [trx, row] = exitDocuments.insert.mock.calls[0];
    expect(trx).toBe(exitDocuments.allocateNumber.mock.calls[0][0]);
    expect(row).toMatchObject({
      movement_id: 31,
      container_id: 5,
      document_number: 'BS-2026-000012',
      destination_type: 'terminal',
      destination_name: 'CAMRAIL Bonabéri',
      destination_address: 'Zone portuaire',
      reason: 'export',
      reason_note: null,
      vessel_name: 'MSC Anna',
      voyage_number: '045E',
      seal_number: 'P123',
      notes: 'Fragile',
      processed: true,
      language: 'fr',
      issued_by: 2,
    });
    expect(row.verification_code).toMatch(/^[A-Z0-9]{12}$/);
    expect(document.document_number).toBe('BS-2026-000012');
  });

  it('numbers the document with the year in Douala, not in UTC', async () => {
    // 31 décembre 23 h 30 UTC = 1er janvier 00 h 30 à Douala (UTC+1).
    await run(INPUT, { now: new Date('2026-12-31T23:30:00Z') });
    expect(exitDocuments.allocateNumber.mock.calls[0][1]).toBe(2027);

    exitDocuments.allocateNumber.mockClear();
    await run(INPUT, { now: new Date('2026-06-15T12:00:00Z') });
    expect(exitDocuments.allocateNumber.mock.calls[0][1]).toBe(2026);
  });

  it('freezes everything the document shows, phones in full', async () => {
    await run();

    const snapshot = JSON.parse(exitDocuments.insert.mock.calls[0][1].snapshot);
    expect(snapshot).toEqual({
      container: { number: 'MSCU1234567', type: '40FT', state: 'PLEIN', category: 'standard', merchandise: 'Cacao' },
      booking: { id: 10, number: 'BK-001', shipping_company: 'MSC' },
      shipper: { id: 3, code: 'CLI-3', name: 'SOCOPAO', phone: '+237699000111' },
      consignee: { id: 4, code: 'CLI-4', name: 'CAMRAIL', phone: '+237677123456' },
      vehicle: { id: 7, plate_number: 'TRSRLT0018', trailer_plate_number: 'SR1234', type: 'TRACTEUR_SEMI' },
      driver: { id: 12, name: 'Paul Ngono', phone: '+237655000222', permit_number: 'P-77' },
      issuer: { id: 2, name: 'Aline Mbarga' },
      arrived_at: '2026-10-01T08:00:00.000Z',
      exited_at: '2026-10-20T09:30:00.000Z',
    });
  });

  it('uses the driver the movement really got (the one of the vehicle by default)', async () => {
    await run({ ...INPUT, driver_id: undefined });
    expect(JSON.parse(exitDocuments.insert.mock.calls[0][1].snapshot).driver.id).toBe(12);
  });

  it('tolerates a container without consignee', async () => {
    lifecycle.recordOut.mockResolvedValue({ ...RECORDED, consignee_client_id: null });
    await run();
    expect(JSON.parse(exitDocuments.insert.mock.calls[0][1].snapshot).consignee).toBeNull();
  });

  it('writes the document in the language of the account, French by default', async () => {
    await db.transaction((trx) => service.exitContainer({ ...ACTOR, language: 'en' }, 5, INPUT, trx));
    expect(exitDocuments.insert.mock.calls[0][1].language).toBe('en');

    await db.transaction((trx) => service.exitContainer({ ...ACTOR, language: undefined }, 5, INPUT, trx));
    expect(exitDocuments.insert.mock.calls[1][1].language).toBe('fr');
  });

  it('lets a refusal of the exit (vehicle in mission, driver inactive…) pass through without a number', async () => {
    lifecycle.recordOut.mockRejectedValue(Object.assign(new Error('Le véhicule est en mission'), { status: 409 }));

    await expect(run()).rejects.toMatchObject({ status: 409 });
    expect(exitDocuments.allocateNumber).not.toHaveBeenCalled();
  });

  it('refuses a full container without seal number, before any number is consumed', async () => {
    await expect(run({ ...INPUT, seal_number: undefined })).rejects.toMatchObject({
      status: 400,
      message: 'Le numéro de plomb est obligatoire pour un conteneur plein.',
    });
    await expect(run({ ...INPUT, seal_number: null })).rejects.toMatchObject({ status: 400 });
    expect(exitDocuments.allocateNumber).not.toHaveBeenCalled();
  });

  it('lets an empty container leave without seal', async () => {
    lifecycle.recordOut.mockResolvedValue({ ...RECORDED, state: 'VIDE' });
    await expect(run({ ...INPUT, seal_number: undefined })).resolves.toMatchObject({ document: { seal_number: null } });
  });

  it('does not touch the assignments by default', async () => {
    const result = await run({ ...INPUT, driver_id: 12 });
    expect(vehicleModel.assignDriver).not.toHaveBeenCalled();
    expect(result.assignment).toBeNull();
  });

  it('assigns the driver to a vehicle without driver, after the exit, in the same transaction', async () => {
    db.fake.when(/select "id", "plate_number", "driver_id" from "vehicles"/, [{ id: 7, plate_number: 'TRSRLT0018', driver_id: null }]);
    vehicleModel.assignDriver.mockResolvedValue({ id: 7, plate_number: 'TRSRLT0018', driver_id: 12, driver: { id: 12, full_name: 'Paul Ngono' } });

    const result = await run({ ...INPUT, driver_id: 12, assign_driver: true });

    expect(vehicleModel.assignDriver).toHaveBeenCalledWith(7, 12, expect.anything());
    expect(vehicleModel.assignDriver.mock.calls[0][2]).toBe(exitDocuments.insert.mock.calls[0][0]);
    expect(lifecycle.recordOut.mock.invocationCallOrder[0]).toBeLessThan(vehicleModel.assignDriver.mock.invocationCallOrder[0]);
    expect(result.assignment).toEqual({ vehicle_id: 7, plate_number: 'TRSRLT0018', driver_id: 12, driver_name: 'Paul Ngono' });
  });

  it('refuses to replace the driver a vehicle already has (a mission substitute is not an assignment)', async () => {
    db.fake.when(/select "id", "plate_number", "driver_id" from "vehicles"/, [{ id: 7, plate_number: 'TRSRLT0018', driver_id: 4 }]);

    await expect(run({ ...INPUT, driver_id: 12, assign_driver: true })).rejects.toMatchObject({
      status: 409,
      message: "Le véhicule TRSRLT0018 a déjà un chauffeur affecté : l'affectation durable ne concerne qu'un véhicule sans chauffeur.",
    });
    expect(vehicleModel.assignDriver).not.toHaveBeenCalled();
  });

  it('lets a refusal of the assignment (driver of another vehicle…) cancel the whole exit', async () => {
    db.fake.when(/select "id", "plate_number", "driver_id" from "vehicles"/, [{ id: 7, plate_number: 'TRSRLT0018', driver_id: null }]);
    vehicleModel.assignDriver.mockRejectedValue(Object.assign(new Error('Paul Ngono conduit déjà le véhicule LT123'), { status: 409 }));

    await expect(run({ ...INPUT, driver_id: 12, assign_driver: true })).rejects.toMatchObject({ status: 409 });
  });
});

describe('cancelLastExit', () => {
  it('cancels the exit then its document, with the same reason', async () => {
    lifecycle.cancelExit.mockResolvedValue({ id: 5, cancelled_movement_id: 31 });
    exitDocuments.cancelByMovement.mockResolvedValue({ id: 1, document_number: 'BS-2026-000012' });

    const result = await db.transaction((trx) => service.cancelLastExit(ACTOR, 5, { reason: 'Erreur de saisie' }, trx));

    expect(lifecycle.cancelExit).toHaveBeenCalledWith(5, { reason: 'Erreur de saisie', userId: 2 }, expect.anything());
    expect(exitDocuments.cancelByMovement).toHaveBeenCalledWith(expect.anything(), 31, { userId: 2, reason: 'Erreur de saisie' });
    expect(result).toMatchObject({ cancelled_movement_id: 31, cancelled_document_number: 'BS-2026-000012' });
  });

  it('cancelling a processing uses the stricter rule (treated only)', async () => {
    lifecycle.cancelProcessing.mockResolvedValue({ id: 5, cancelled_movement_id: 31 });
    exitDocuments.cancelByMovement.mockResolvedValue(null);

    const result = await db.transaction((trx) => service.cancelLastExit(ACTOR, 5, { reason: 'Erreur', onlyTreated: true }, trx));

    expect(lifecycle.cancelProcessing).toHaveBeenCalled();
    expect(lifecycle.cancelExit).not.toHaveBeenCalled();
    // Sortie importée : pas de bon à annuler.
    expect(result.cancelled_document_number).toBeNull();
  });

  it('returns null for an unknown container and cancels nothing', async () => {
    lifecycle.cancelExit.mockResolvedValue(null);

    await expect(db.transaction((trx) => service.cancelLastExit(ACTOR, 99, { reason: 'x' }, trx))).resolves.toBeNull();
    expect(exitDocuments.cancelByMovement).not.toHaveBeenCalled();
  });
});

describe('returnContainer / markTreated', () => {
  it('records the return with the author, vehicle and driver being optional', async () => {
    lifecycle.recordIn.mockResolvedValue({ id: 5 });

    await service.returnContainer(ACTOR, 5, {}, 'trx');
    await service.returnContainer(ACTOR, 5, { vehicle_id: 7, driver_id: null }, 'trx');

    expect(lifecycle.recordIn).toHaveBeenNthCalledWith(1, 5, { vehicle_id: undefined, driver_id: undefined, user_id: 2 }, 'trx');
    expect(lifecycle.recordIn).toHaveBeenNthCalledWith(2, 5, { vehicle_id: 7, driver_id: undefined, user_id: 2 }, 'trx');
  });

  it('marks treated without a new movement', async () => {
    lifecycle.markTreated.mockResolvedValue({ id: 5, status: 'traite' });
    await expect(service.markTreated(5, 'trx')).resolves.toEqual({ id: 5, status: 'traite' });
    expect(lifecycle.markTreated).toHaveBeenCalledWith(5, 'trx');
  });
});

describe('yearInDouala', () => {
  it('follows the local calendar', () => {
    expect(service.yearInDouala(new Date('2026-12-31T22:59:59Z'))).toBe(2026);
    expect(service.yearInDouala(new Date('2026-12-31T23:00:00Z'))).toBe(2027);
  });
});
