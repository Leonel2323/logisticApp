jest.mock('../../models/userModel', () => ({
  findByEmail: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
}));
jest.mock('../../services/auditService', () => ({ logSafely: jest.fn() }));
jest.mock('../../services/userService', () => ({ changePassword: jest.fn() }));
jest.mock('../../services/authService', () => ({
  hashPassword: jest.fn(),
  comparePassword: jest.fn(),
  verifyPasswordOrDecoy: jest.fn(),
  generateToken: jest.fn(),
  verifyToken: jest.fn(),
}));

const userModel = require('../../models/userModel');
const { verifyPasswordOrDecoy: comparePassword, generateToken } = require('../../services/authService');
const userService = require('../../services/userService');
const { login, me, changePassword, logout } = require('../authController');

function mockRes() {
  return {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    end: jest.fn().mockReturnThis(),
  };
}

afterEach(() => {
  jest.clearAllMocks();
});

describe('login', () => {
  const user = { id: 1, email: 'a@b.com', role: 'operator', is_active: true, can_import: false, password_hash: 'hashed' };

  it('returns a token and the user without password_hash on valid credentials', async () => {
    userModel.findByEmail.mockResolvedValue(user);
    comparePassword.mockResolvedValue(true);
    generateToken.mockReturnValue('jwt.token.value');

    const req = { body: { email: 'a@b.com', password: 'password123' } };
    const res = mockRes();
    const next = jest.fn();

    await login(req, res, next);

    const payload = res.json.mock.calls[0][0];
    expect(payload.data.token).toBe('jwt.token.value');
    expect(payload.data.user).not.toHaveProperty('password_hash');
    expect(payload.data.user.id).toBe(1);
    // Permissions effectives : l'interface s'adapte dès la connexion.
    expect(payload.data.user.permissions).toEqual(expect.arrayContaining(['bookings:read', 'containers:create']));
    expect(payload.data.user.permissions).not.toContain('cash:read');
  });

  it('refuses a deactivated account (403) once the password is checked, without a token', async () => {
    userModel.findByEmail.mockResolvedValue({ ...user, is_active: false });
    comparePassword.mockResolvedValue(true);

    const req = { body: { email: 'a@b.com', password: 'password123' } };
    const res = mockRes();

    await login(req, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Ce compte est désactivé. Contactez un administrateur.' }));
    expect(generateToken).not.toHaveBeenCalled();
  });

  it('answers a deactivated account with a wrong password like any wrong password (401)', async () => {
    userModel.findByEmail.mockResolvedValue({ ...user, is_active: false });
    comparePassword.mockResolvedValue(false);

    const req = { body: { email: 'a@b.com', password: 'wrong' } };
    const res = mockRes();

    await login(req, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('rejects with a generic message when the user does not exist', async () => {
    userModel.findByEmail.mockResolvedValue(null);
    comparePassword.mockResolvedValue(false);

    const req = { body: { email: 'nope@b.com', password: 'password123' } };
    const res = mockRes();
    const next = jest.fn();

    await login(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Email ou mot de passe incorrect.' }));
  });

  it('spends the same password check on an unknown email (response time does not reveal the accounts)', async () => {
    userModel.findByEmail.mockResolvedValue(null);
    comparePassword.mockResolvedValue(false);

    await login({ body: { email: 'nope@b.com', password: 'password123' } }, mockRes(), jest.fn());

    expect(comparePassword).toHaveBeenCalledWith('password123', undefined);
  });

  it('rejects with the same generic message when the password is incorrect', async () => {
    userModel.findByEmail.mockResolvedValue(user);
    comparePassword.mockResolvedValue(false);

    const req = { body: { email: 'a@b.com', password: 'wrong' } };
    const res = mockRes();
    const next = jest.fn();

    await login(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Email ou mot de passe incorrect.' }));
  });
});

describe('me', () => {
  it('returns the user loaded by authenticate, with its effective permissions, without a database call', async () => {
    const req = { user: { id: 3, email: 's@b.com', role: 'supervisor', is_active: true, can_import: true } };
    const res = mockRes();

    await me(req, res, jest.fn());

    const { data } = res.json.mock.calls[0][0];
    expect(data).toMatchObject({ id: 3, email: 's@b.com', role: 'supervisor', can_import: true });
    expect(data.permissions).toContain('imports:create');
    expect(data.permissions).not.toContain('bookings:delete');
    expect(userModel.findById).not.toHaveBeenCalled();
  });
});

describe('changePassword', () => {
  it('changes the password of the logged-in user only, and hands over the token of the new session', async () => {
    userService.changePassword.mockResolvedValue({ user: { id: 4 }, token: 'jeton.nouveau' });
    const req = { user: { id: 4 }, body: { current_password: 'Ancien-mot-2026', new_password: 'Nouveau-mot-2026' } };
    const res = mockRes();

    await changePassword(req, res, jest.fn());

    expect(userService.changePassword).toHaveBeenCalledWith({ id: 4 }, 'Ancien-mot-2026', 'Nouveau-mot-2026');
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { message: 'Mot de passe modifié.', token: 'jeton.nouveau' } }));
  });

  it('forwards a refusal to the error handler', async () => {
    const error = Object.assign(new Error('Le mot de passe actuel est incorrect.'), { status: 400 });
    userService.changePassword.mockRejectedValue(error);
    const next = jest.fn();

    await changePassword({ user: { id: 4 }, body: {} }, mockRes(), next);

    expect(next).toHaveBeenCalledWith(error);
  });
});

describe('logout', () => {
  it('returns a confirmation message', async () => {
    const req = {};
    const res = mockRes();
    const next = jest.fn();

    await logout(req, res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { message: 'Déconnexion réussie.' } }));
  });
});
