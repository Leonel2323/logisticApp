jest.mock('../../services/auditService', () => ({
  record: jest.fn(async (req, spec, work) => work('trx')),
  logSafely: jest.fn(async () => {}),
}));
jest.mock('../../models/fuelModel', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  getStats: jest.fn(),
  getStatsByVehicle: jest.fn(),
  detectAnomalies: jest.fn(),
  getStations: jest.fn(),
  exportRows: jest.fn(),
}));

const audit = require('../../services/auditService');
const fuelModel = require('../../models/fuelModel');
const controller = require('../fuelController');

function mockRes() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    end: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
  };
}

const user = (role) => ({ id: 4, role, is_active: true, can_import: false });
const ADMIN = user('admin');
const SUPERVISOR = user('supervisor');
const OPERATOR = user('operator');
const VIEWER = user('viewer');

const ANOMALY = Object.freeze({ code: 'prix_litre_eleve', message: 'Prix du litre…', value: 1250, reference: 780, ratio: 1.6 });
const TRANSACTION = Object.freeze({
  id: 31,
  vehicle_id: 7,
  quantity_liters: 120,
  amount: 99600,
  mileage: 152300,
  station: 'Total Bonabéri',
  transaction_date: '2026-10-12',
  vehicle: { id: 7, plate_number: 'TRSRLT0018' },
  anomalies: [ANOMALY],
});
const { anomalies: _hidden, ...WITHOUT_ANOMALIES } = TRANSACTION;
const PAGINATION = Object.freeze({ page: 1, limit: 10, total: 1, totalPages: 1 });
const STATS = Object.freeze({ count: 1, total_liters: 120, total_amount: 99600, cost_per_liter_avg: 830, anomalies_count: 1 });

const body = (res) => res.json.mock.calls[0][0];

afterEach(() => {
  jest.clearAllMocks();
});

describe('list', () => {
  it('returns the page under « transactions », anomalies included for managers', async () => {
    fuelModel.findAll.mockResolvedValue({ data: [TRANSACTION], pagination: PAGINATION });
    const req = { user: SUPERVISOR, query: { page: 1, limit: 20, station: 'TOTAL' } };
    const res = mockRes();

    await controller.list(req, res, jest.fn());

    expect(fuelModel.findAll).toHaveBeenCalledWith(req.query);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(body(res)).toEqual({ success: true, data: { transactions: [TRANSACTION], pagination: PAGINATION }, error: null });
  });

  it.each([
    ['operator', OPERATOR],
    ['viewer', VIEWER],
  ])('hides the anomalies from the %s (fraud detection stays confidential)', async (_role, account) => {
    fuelModel.findAll.mockResolvedValue({ data: [TRANSACTION], pagination: PAGINATION });
    const res = mockRes();

    await controller.list({ user: account, query: {} }, res, jest.fn());

    expect(body(res).data.transactions).toEqual([WITHOUT_ANOMALIES]);
  });

  it('forwards errors to next', async () => {
    const err = new Error('boom');
    fuelModel.findAll.mockRejectedValue(err);
    const next = jest.fn();

    await controller.list({ user: ADMIN, query: {} }, mockRes(), next);

    expect(next).toHaveBeenCalledWith(err);
  });
});

describe('getOne', () => {
  it('returns the transaction (id converted to a number)', async () => {
    fuelModel.findById.mockResolvedValue(TRANSACTION);
    const res = mockRes();

    await controller.getOne({ user: ADMIN, params: { id: '31' } }, res, jest.fn());

    expect(fuelModel.findById).toHaveBeenCalledWith(31);
    expect(body(res).data).toEqual(TRANSACTION);
  });

  it('hides the anomalies from an operator', async () => {
    fuelModel.findById.mockResolvedValue(TRANSACTION);
    const res = mockRes();

    await controller.getOne({ user: OPERATOR, params: { id: 31 } }, res, jest.fn());

    expect(body(res).data).toEqual(WITHOUT_ANOMALIES);
  });

  it('returns 404 in French', async () => {
    fuelModel.findById.mockResolvedValue(null);
    const res = mockRes();

    await controller.getOne({ user: ADMIN, params: { id: 99 } }, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(404);
    expect(body(res)).toEqual({ success: false, data: null, error: 'Transaction de carburant introuvable.' });
  });
});

describe('create', () => {
  const payload = { vehicle_id: 7, quantity_liters: 120, amount: 99600, mileage: 152300, transaction_date: '2026-10-12' };

  it('records the refuel and its audit entry in one transaction, authored by the current user', async () => {
    fuelModel.create.mockResolvedValue(TRANSACTION);
    const res = mockRes();
    const req = { user: OPERATOR, body: payload };

    await controller.create(req, res, jest.fn());

    expect(fuelModel.create).toHaveBeenCalledWith({ ...payload, created_by: 4 }, 'trx');
    const [, spec] = audit.record.mock.calls[0];
    expect(spec).toMatchObject({ action: 'fuel.create', resource: 'fuel_transactions' });
    expect(spec.details(TRANSACTION)).toEqual({
      vehicle_id: 7,
      plate_number: 'TRSRLT0018',
      quantity_liters: 120,
      amount: 99600,
      mileage: 152300,
      station: 'Total Bonabéri',
      transaction_date: '2026-10-12',
    });
    expect(res.status).toHaveBeenCalledWith(201);
    // L'operator qui saisit ne voit pas le verdict de détection.
    expect(body(res).data).toEqual(WITHOUT_ANOMALIES);
  });

  it('cannot be authored by someone else (created_by from the body is overwritten)', async () => {
    fuelModel.create.mockResolvedValue(TRANSACTION);

    await controller.create({ user: ADMIN, body: { ...payload, created_by: 999 } }, mockRes(), jest.fn());

    expect(fuelModel.create.mock.calls[0][0].created_by).toBe(4);
  });

  it('forwards business errors (409 mileage) to next', async () => {
    const err = Object.assign(new Error('Kilométrage incohérent…'), { status: 409 });
    fuelModel.create.mockRejectedValue(err);
    const next = jest.fn();

    await controller.create({ user: ADMIN, body: payload }, mockRes(), next);

    expect(next).toHaveBeenCalledWith(err);
  });
});

describe('update', () => {
  it('saves the changes and audits each changed field, before and after', async () => {
    const updated = { ...TRANSACTION, amount: 98000, station: null };
    fuelModel.findById.mockResolvedValue(TRANSACTION);
    fuelModel.update.mockResolvedValue(updated);
    const res = mockRes();

    await controller.update({ user: SUPERVISOR, params: { id: '31' }, body: { amount: 98000, station: '' } }, res, jest.fn());

    expect(fuelModel.findById).toHaveBeenCalledWith(31, 'trx');
    expect(fuelModel.update).toHaveBeenCalledWith(31, { amount: 98000, station: '' }, 'trx');
    const [, spec] = audit.record.mock.calls[0];
    expect(spec).toMatchObject({ action: 'fuel.update', resource: 'fuel_transactions', resourceId: 31 });
    const result = await audit.record.mock.results[0].value;
    expect(spec.details(result)).toEqual({
      plate_number: 'TRSRLT0018',
      changes: { amount: { from: 99600, to: 98000 }, station: { from: 'Total Bonabéri', to: null } },
      // Pour la notification à l'auteur du plein : ce qui le nomme, et qui l'a saisi.
      label: 'TRSRLT0018',
      transaction_date: '2026-10-12',
      created_by: TRANSACTION.created_by ?? null,
    });
    expect(spec.skip(result)).toBe(false);
    expect(body(res).data).toEqual(updated);
  });

  it('records who entered the refuel, for the notification of its author', async () => {
    fuelModel.findById.mockResolvedValue({ ...TRANSACTION, created_by: 3 });
    fuelModel.update.mockResolvedValue({ ...TRANSACTION, amount: 98000, created_by: 3 });

    await controller.update({ user: SUPERVISOR, params: { id: '31' }, body: { amount: 98000 } }, mockRes(), jest.fn());

    const [, spec] = audit.record.mock.calls[0];
    const result = await audit.record.mock.results[0].value;
    expect(spec.details(result)).toMatchObject({ label: 'TRSRLT0018', created_by: 3 });
  });

  it('names both plates when the refuel moves to another vehicle', async () => {
    fuelModel.findById.mockResolvedValue(TRANSACTION);
    fuelModel.update.mockResolvedValue({ ...TRANSACTION, vehicle_id: 8, vehicle: { id: 8, plate_number: 'LT1234AB' } });

    await controller.update({ user: ADMIN, params: { id: 31 }, body: { vehicle_id: 8 } }, mockRes(), jest.fn());

    const [, spec] = audit.record.mock.calls[0];
    const result = await audit.record.mock.results[0].value;
    expect(spec.details(result).changes).toEqual({
      vehicle_id: { from: 7, to: 8, from_plate_number: 'TRSRLT0018', to_plate_number: 'LT1234AB' },
    });
  });

  it('skips the audit entry when nothing changed', async () => {
    fuelModel.findById.mockResolvedValue(TRANSACTION);
    fuelModel.update.mockResolvedValue(TRANSACTION);

    await controller.update({ user: ADMIN, params: { id: 31 }, body: { amount: 99600 } }, mockRes(), jest.fn());

    const [, spec] = audit.record.mock.calls[0];
    expect(spec.skip(await audit.record.mock.results[0].value)).toBe(true);
  });

  it('returns 404 in French without calling update', async () => {
    fuelModel.findById.mockResolvedValue(null);
    const res = mockRes();

    await controller.update({ user: ADMIN, params: { id: 99 }, body: { amount: 1 } }, res, jest.fn());

    expect(fuelModel.update).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(404);
    expect(body(res).error).toBe('Transaction de carburant introuvable.');
  });
});

describe('remove', () => {
  const DELETED = { id: 31, vehicle_id: 7, quantity_liters: 120, amount: 99600, mileage: 152300, station: 'Total', transaction_date: '2026-10-12' };

  it('soft-deletes with an audit entry and answers 204', async () => {
    fuelModel.remove.mockResolvedValue(DELETED);
    const res = mockRes();

    await controller.remove({ user: ADMIN, params: { id: '31' } }, res, jest.fn());

    expect(fuelModel.remove).toHaveBeenCalledWith(31, 'trx');
    const [, spec] = audit.record.mock.calls[0];
    expect(spec).toMatchObject({ action: 'fuel.delete', resource: 'fuel_transactions', resourceId: 31 });
    expect(spec.details(DELETED)).toEqual({
      vehicle_id: 7,
      quantity_liters: 120,
      amount: 99600,
      mileage: 152300,
      station: 'Total',
      transaction_date: '2026-10-12',
      label: DELETED.vehicle?.plate_number ?? null,
      created_by: DELETED.created_by ?? null,
    });
    expect(res.status).toHaveBeenCalledWith(204);
    expect(res.end).toHaveBeenCalled();
  });

  it('returns 404 in French', async () => {
    fuelModel.remove.mockResolvedValue(null);
    const res = mockRes();

    await controller.remove({ user: ADMIN, params: { id: 99 } }, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(404);
    expect(body(res).error).toBe('Transaction de carburant introuvable.');
  });
});

describe('stats', () => {
  it('returns the KPIs for the filters', async () => {
    fuelModel.getStats.mockResolvedValue(STATS);
    const res = mockRes();
    const req = { user: ADMIN, query: { vehicle_id: 7 } };

    await controller.stats(req, res, jest.fn());

    expect(fuelModel.getStats).toHaveBeenCalledWith(req.query);
    expect(body(res).data).toEqual(STATS);
  });

  it('hides the anomaly count from a viewer', async () => {
    fuelModel.getStats.mockResolvedValue(STATS);
    const res = mockRes();

    await controller.stats({ user: VIEWER, query: {} }, res, jest.fn());

    expect(body(res).data).not.toHaveProperty('anomalies_count');
    expect(body(res).data.total_liters).toBe(120);
  });
});

describe('statsByVehicle', () => {
  const VEHICLE_STATS = {
    vehicle: { id: 7, plate_number: 'TRSRLT0018' },
    ...STATS,
    last_mileage: 152300,
    monthly: [{ month: '2026-10', count: 1, anomalies_count: 1 }],
  };

  it('returns the KPIs of the vehicle over the requested months', async () => {
    fuelModel.getStatsByVehicle.mockResolvedValue(VEHICLE_STATS);
    const res = mockRes();

    await controller.statsByVehicle({ user: SUPERVISOR, params: { vehicleId: 7 }, query: { months: 6 } }, res, jest.fn());

    expect(fuelModel.getStatsByVehicle).toHaveBeenCalledWith(7, { months: 6 });
    expect(body(res).data).toEqual(VEHICLE_STATS);
  });

  it('hides the anomaly counts, monthly ones included, from an operator', async () => {
    fuelModel.getStatsByVehicle.mockResolvedValue(VEHICLE_STATS);
    const res = mockRes();

    await controller.statsByVehicle({ user: OPERATOR, params: { vehicleId: 7 }, query: {} }, res, jest.fn());

    expect(body(res).data).not.toHaveProperty('anomalies_count');
    expect(body(res).data.monthly).toEqual([{ month: '2026-10', count: 1 }]);
  });

  it('returns 404 in French for a missing vehicle', async () => {
    fuelModel.getStatsByVehicle.mockResolvedValue(null);
    const res = mockRes();

    await controller.statsByVehicle({ user: ADMIN, params: { vehicleId: 99 }, query: {} }, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(404);
    expect(body(res).error).toBe('Véhicule introuvable.');
  });
});

describe('anomalies', () => {
  it('returns the suspicious transactions of the fleet, paginated', async () => {
    fuelModel.detectAnomalies.mockResolvedValue({ data: [TRANSACTION], pagination: PAGINATION });
    const res = mockRes();
    const req = { user: ADMIN, query: { vehicle_id: 7, page: 1, limit: 10 } };

    await controller.anomalies(req, res, jest.fn());

    expect(fuelModel.detectAnomalies).toHaveBeenCalledWith(null, req.query);
    expect(body(res).data).toEqual({ transactions: [TRANSACTION], pagination: PAGINATION });
  });
});

describe('stations', () => {
  it('returns the known stations', async () => {
    const stations = [{ name: 'Total Bonabéri', count: 12 }];
    fuelModel.getStations.mockResolvedValue(stations);
    const res = mockRes();

    await controller.stations({ user: VIEWER, query: {} }, res, jest.fn());

    expect(body(res).data).toEqual({ stations });
  });
});

describe('exportCsv', () => {
  const ROWS = [TRANSACTION];

  it('sends a CSV attachment named after the period, and logs the export', async () => {
    fuelModel.exportRows.mockResolvedValue(ROWS);
    const res = mockRes();
    const req = { user: OPERATOR, ip: '10.0.0.8', query: { vehicle_id: 7, date_from: '2026-04-01', date_to: '2026-04-30' } };

    await controller.exportCsv(req, res, jest.fn());

    expect(fuelModel.exportRows).toHaveBeenCalledWith(req.query, { suspiciousOnly: false });
    expect(res.set).toHaveBeenCalledWith('Content-Type', 'text/csv; charset=utf-8');
    expect(res.set).toHaveBeenCalledWith('Content-Disposition', 'attachment; filename="carburant_2026-04-01_2026-04-30.csv"');
    expect(res.status).toHaveBeenCalledWith(200);
    const csv = res.send.mock.calls[0][0];
    expect(csv.startsWith('\uFEFFDate;')).toBe(true);
    // Operator : jamais la colonne des anomalies.
    expect(csv).not.toMatch(/Anomalies/);
    expect(audit.logSafely).toHaveBeenCalledWith({
      userId: 4,
      action: 'fuel.export',
      resource: 'fuel_transactions',
      details: { filters: req.query, suspicious_only: false, rows: 1 },
      ip: '10.0.0.8',
    });
  });

  it('includes the anomalies for a manager, and can export only the suspicious ones', async () => {
    fuelModel.exportRows.mockResolvedValue(ROWS);
    const res = mockRes();

    await controller.exportCsv({ user: SUPERVISOR, query: { suspicious: true } }, res, jest.fn());

    expect(fuelModel.exportRows).toHaveBeenCalledWith({}, { suspiciousOnly: true });
    expect(res.send.mock.calls[0][0]).toMatch(/;Anomalies\r\n/);
  });

  it('refuses the suspicious-only export to someone who may not see anomalies (403)', async () => {
    const res = mockRes();

    await controller.exportCsv({ user: VIEWER, query: { suspicious: true } }, res, jest.fn());

    expect(fuelModel.exportRows).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(body(res).error).toBe('Accès refusé : seuls un administrateur ou un superviseur voient les anomalies.');
  });

  it('forwards the « too many rows » refusal to next', async () => {
    const err = Object.assign(new Error('Trop de transactions à exporter…'), { status: 400 });
    fuelModel.exportRows.mockRejectedValue(err);
    const next = jest.fn();

    await controller.exportCsv({ user: ADMIN, query: {} }, mockRes(), next);

    expect(next).toHaveBeenCalledWith(err);
    expect(audit.logSafely).not.toHaveBeenCalled();
  });
});
