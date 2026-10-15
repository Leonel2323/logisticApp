jest.mock('../../config/db', () => {
  const db = jest.fn();
  db.transaction = jest.fn();
  return db;
});
jest.mock('../../models/auditLogModel', () => ({ insert: jest.fn() }));

const db = require('../../config/db');
const auditLogModel = require('../../models/auditLogModel');
const audit = require('../auditService');

const req = { user: { id: 4, role: 'supervisor' }, ip: '10.0.0.8' };

beforeEach(() => {
  jest.clearAllMocks();
  db.transaction.mockImplementation((callback) => callback('trx'));
  auditLogModel.insert.mockResolvedValue(undefined);
});

describe('sanitize', () => {
  it('removes every secret, at any depth, whatever the case of the key', () => {
    expect(
      audit.sanitize({
        email: 'a@example.com',
        password: 'x',
        new_password: 'x',
        temporary_password: 'x',
        password_hash: 'x',
        Token: 'x',
        nested: { apiSecret: 'x', keep: 1, list: [{ refresh_token: 'x', id: 2 }] },
      })
    ).toEqual({ email: 'a@example.com', nested: { keep: 1, list: [{ id: 2 }] } });
  });

  it('keeps dates and scalar values unchanged', () => {
    const date = new Date('2026-10-11T08:00:00Z');
    expect(audit.sanitize({ at: date, n: 1, ok: true, none: null })).toEqual({ at: date, n: 1, ok: true, none: null });
    expect(audit.sanitize(undefined)).toBeNull();
  });
});

describe('log', () => {
  it('writes the entry with the given transaction, details sanitized', async () => {
    await audit.log({ userId: 4, action: 'user.update', resource: 'users', resourceId: 7, details: { role: 'viewer', password: 'x' } }, 'trx');

    expect(auditLogModel.insert).toHaveBeenCalledWith(
      { user_id: 4, action: 'user.update', resource: 'users', resource_id: '7', details: { role: 'viewer' }, ip: null },
      'trx'
    );
  });
});

describe('record : action et journal dans la même transaction', () => {
  it('runs the work and the audit entry in one transaction, with the actor and the IP', async () => {
    const work = jest.fn(async (trx) => ({ id: 12, trx }));

    const result = await audit.record(req, { action: 'booking.create', resource: 'bookings', details: (r) => ({ id: r.id }) }, work);

    expect(result).toEqual({ id: 12, trx: 'trx' });
    expect(work).toHaveBeenCalledWith('trx');
    expect(auditLogModel.insert).toHaveBeenCalledWith(
      { user_id: 4, action: 'booking.create', resource: 'bookings', resource_id: '12', details: { id: 12 }, ip: '10.0.0.8' },
      'trx'
    );
  });

  it('uses the given resource id when the result has none (delete)', async () => {
    await audit.record(req, { action: 'container.delete', resource: 'containers', resourceId: '5' }, async () => ({ deleted: true }));

    expect(auditLogModel.insert.mock.calls[0][0].resource_id).toBe('5');
  });

  it('writes nothing when the action finds nothing (404)', async () => {
    await expect(audit.record(req, { action: 'booking.update', resource: 'bookings' }, async () => null)).resolves.toBeNull();
    expect(auditLogModel.insert).not.toHaveBeenCalled();
  });

  it('returns the result without writing when skip() says nothing happened (no-op update)', async () => {
    const result = { id: 3, changes: {} };
    const spec = { action: 'fuel.update', resource: 'fuel_transactions', skip: (r) => Object.keys(r.changes).length === 0 };

    await expect(audit.record(req, spec, async () => result)).resolves.toBe(result);
    expect(auditLogModel.insert).not.toHaveBeenCalled();
  });

  it('writes nothing and rethrows when the action fails (the transaction is rolled back)', async () => {
    const error = Object.assign(new Error('Le numéro est déjà utilisé.'), { status: 409 });

    await expect(audit.record(req, { action: 'booking.create', resource: 'bookings' }, async () => { throw error; })).rejects.toBe(error);
    expect(auditLogModel.insert).not.toHaveBeenCalled();
  });

  it('fails the whole action if the audit entry cannot be written (no action without a trace)', async () => {
    auditLogModel.insert.mockRejectedValue(new Error('audit indisponible'));

    await expect(audit.record(req, { action: 'booking.create', resource: 'bookings' }, async () => ({ id: 1 }))).rejects.toThrow(
      'audit indisponible'
    );
  });
});

describe('logSafely : événements de sécurité (connexion, refus)', () => {
  it('writes outside any transaction', async () => {
    await audit.logSafely({ userId: null, action: 'auth.login_failed', resource: 'auth', details: { email: 'x@example.com' }, ip: '10.0.0.8' });

    expect(auditLogModel.insert).toHaveBeenCalledWith(expect.objectContaining({ action: 'auth.login_failed', user_id: null }), undefined);
  });

  it('never breaks the response when the journal is unavailable', async () => {
    auditLogModel.insert.mockRejectedValue(new Error('audit indisponible'));
    jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(audit.logSafely({ action: 'access.denied', resource: 'bookings' })).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
    console.error.mockRestore();
  });
});
