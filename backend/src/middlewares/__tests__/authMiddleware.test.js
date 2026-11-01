jest.mock('../../services/authService');
jest.mock('../../services/auditService', () => ({ logSafely: jest.fn() }));
jest.mock('../../services/currentUserService', () => ({ getActiveUser: jest.fn(), getPasswordStamp: jest.fn() }));

const { verifyToken } = require('../../services/authService');
const { getActiveUser, getPasswordStamp } = require('../../services/currentUserService');
const { authenticate, requirePermission } = require('../authMiddleware');

const SUPERVISOR = { id: 3, email: 'superviseur@example.com', role: 'supervisor', is_active: true, can_import: false };

function mockRes() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    end: jest.fn().mockReturnThis(),
  };
}

describe('authenticate', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('rejects when the Authorization header is missing', async () => {
    const req = { headers: {} };
    const res = mockRes();
    const next = jest.fn();

    await authenticate(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, error: 'En-tête Authorization manquant ou invalide.' }),
    );
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects when the Authorization header is malformed', async () => {
    const req = { headers: { authorization: 'Token abc' } };
    const res = mockRes();
    const next = jest.fn();

    await authenticate(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects an invalid or expired token', async () => {
    verifyToken.mockImplementation(() => {
      throw new Error('invalid signature');
    });
    const req = { headers: { authorization: 'Bearer badtoken' } };
    const res = mockRes();
    const next = jest.fn();

    await authenticate(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Token invalide ou expiré.' }));
    expect(next).not.toHaveBeenCalled();
  });

  it('loads the user from the database: the role in the token is ignored', async () => {
    // Token émis quand le compte était admin ; il a été rétrogradé depuis.
    verifyToken.mockReturnValue({ id: 3, email: 'superviseur@example.com', role: 'admin' });
    getActiveUser.mockResolvedValue(SUPERVISOR);
    const req = { headers: { authorization: 'Bearer goodtoken' } };
    const res = mockRes();
    const next = jest.fn();

    await authenticate(req, res, next);

    expect(getActiveUser).toHaveBeenCalledWith(3);
    expect(req.user).toEqual(SUPERVISOR);
    expect(next).toHaveBeenCalledWith();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('rejects (401) a valid token whose account is deactivated or no longer exists', async () => {
    verifyToken.mockReturnValue({ id: 3, role: 'supervisor' });
    getActiveUser.mockResolvedValue(null);
    const req = { headers: { authorization: 'Bearer goodtoken' } };
    const res = mockRes();
    const next = jest.fn();

    await authenticate(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Compte désactivé ou introuvable.' }));
    expect(next).not.toHaveBeenCalled();
  });

  it('accepts a token whose password stamp is still the one of the account', async () => {
    verifyToken.mockReturnValue({ id: 3, pv: 'stamp-actuel' });
    getActiveUser.mockResolvedValue(SUPERVISOR);
    getPasswordStamp.mockResolvedValue('stamp-actuel');
    const req = { headers: { authorization: 'Bearer goodtoken' } };
    const next = jest.fn();

    await authenticate(req, mockRes(), next);

    expect(getPasswordStamp).toHaveBeenCalledWith(3);
    expect(next).toHaveBeenCalledWith();
    expect(req.user).toEqual(SUPERVISOR);
  });

  it('rejects (401) a token issued before the last password change or reset', async () => {
    verifyToken.mockReturnValue({ id: 3, pv: 'ancien-stamp' });
    getActiveUser.mockResolvedValue(SUPERVISOR);
    getPasswordStamp.mockResolvedValue('stamp-actuel');
    const req = { headers: { authorization: 'Bearer oldtoken' } };
    const res = mockRes();
    const next = jest.fn();

    await authenticate(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'Session expirée : le mot de passe a été changé. Reconnectez-vous.' })
    );
    expect(next).not.toHaveBeenCalled();
    expect(req.user).toBeUndefined();
  });

  it('does not look up the stamp for a token issued before stamps existed (they expire within 7 days)', async () => {
    verifyToken.mockReturnValue({ id: 3 });
    getActiveUser.mockResolvedValue(SUPERVISOR);
    const next = jest.fn();

    await authenticate({ headers: { authorization: 'Bearer goodtoken' } }, mockRes(), next);

    expect(getPasswordStamp).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith();
  });

  it('forwards a database error to the error handler (500), never lets the request through', async () => {
    verifyToken.mockReturnValue({ id: 3 });
    const error = new Error('connexion perdue');
    getActiveUser.mockRejectedValue(error);
    const req = { headers: { authorization: 'Bearer goodtoken' } };
    const res = mockRes();
    const next = jest.fn();

    await authenticate(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(req.user).toBeUndefined();
  });
});

describe('requirePermission', () => {
  it('calls next when the role holds the permission', () => {
    const req = { user: { role: 'supervisor', is_active: true } };
    const res = mockRes();
    const next = jest.fn();

    requirePermission('bookings:create')(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('rejects with a French 403 when the role lacks the permission', () => {
    const req = { user: { role: 'operator', is_active: true } };
    const res = mockRes();
    const next = jest.fn();

    requirePermission('bookings:create')(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Accès refusé : permissions insuffisantes.' }));
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects with 403 when req.user is missing', () => {
    const req = {};
    const res = mockRes();
    const next = jest.fn();

    requirePermission('bookings:read')(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('grants the import to a supervisor only when the admin delegated it', () => {
    const delegated = { user: { ...SUPERVISOR, can_import: true } };
    const plain = { user: SUPERVISOR };
    const next = jest.fn();
    const res = mockRes();

    requirePermission('imports:create')(delegated, mockRes(), next);
    requirePermission('imports:create')(plain, res, jest.fn());

    expect(next).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('blocks every protected route while a temporary password has not been changed (403)', () => {
    const req = { user: { ...SUPERVISOR, must_change_password: true } };
    const res = mockRes();
    const next = jest.fn();

    requirePermission('bookings:read')(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'Vous devez changer votre mot de passe avant de continuer.' })
    );
    expect(next).not.toHaveBeenCalled();
  });

  it('exposes the permission it checks (used by the route audit test)', () => {
    expect(requirePermission('cash:read').permission).toBe('cash:read');
  });

  it('refuses an unknown permission when the routes are declared (typo = crash at startup, not an open route)', () => {
    expect(() => requirePermission('bookigns:create')).toThrow('Permission inconnue : bookigns:create');
  });
});
