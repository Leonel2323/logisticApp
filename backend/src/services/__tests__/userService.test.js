jest.mock('../../config/db', () => {
  const db = jest.fn();
  // La transaction exécute le callback avec un objet trx factice.
  db.transaction = jest.fn((callback) => callback('trx'));
  return db;
});
jest.mock('../../models/userModel', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  findByEmail: jest.fn(),
  findPasswordHash: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  lockActiveAdmins: jest.fn(),
}));
jest.mock('../authService', () => ({
  hashPassword: jest.fn(async (password) => `hash(${password})`),
  comparePassword: jest.fn(),
  generateToken: jest.fn((account) => `jeton(${account.id},${account.password_hash})`),
}));
jest.mock('../currentUserService', () => ({ invalidateUser: jest.fn() }));
jest.mock('../auditService', () => ({ log: jest.fn() }));

const db = require('../../config/db');
const userModel = require('../../models/userModel');
const { comparePassword, generateToken } = require('../authService');
const { invalidateUser } = require('../currentUserService');
const audit = require('../auditService');
const userService = require('../userService');

const ADMIN = { id: 1, role: 'admin', is_active: true, can_import: false };
const user = (id, role, extra = {}) => ({ id, email: `compte${id}@example.com`, role, is_active: true, can_import: false, ...extra });

afterEach(() => {
  jest.clearAllMocks();
});

describe('createUser', () => {
  const NEW = { full_name: 'Test Exemple', email: 'nouveau@example.com', role: 'operator', can_import: false, temporary_password: 'Temporaire-2026' };

  it('stores a bcrypt hash, never the password, and forces a change at first login', async () => {
    userModel.findByEmail.mockResolvedValue(undefined);
    userModel.create.mockImplementation(async (data) => ({ id: 9, ...data, password_hash: undefined }));

    await userService.createUser(ADMIN, NEW);

    const stored = userModel.create.mock.calls[0][0];
    expect(stored).toEqual({
      full_name: 'Test Exemple',
      email: 'nouveau@example.com',
      role: 'operator',
      can_import: false,
      language: 'fr',
      password_hash: 'hash(Temporaire-2026)',
      must_change_password: true,
    });
    expect(stored).not.toHaveProperty('temporary_password');
    expect(userModel.create).toHaveBeenCalledWith(expect.any(Object), 'trx');
    // Journal : qui a créé quel compte, avec quel rôle ; jamais le mot de passe.
    expect(audit.log).toHaveBeenCalledWith(
      { userId: 1, action: 'user.create', resource: 'users', resourceId: 9, details: { email: 'nouveau@example.com', role: 'operator', can_import: false } },
      'trx'
    );
  });

  it('starts in French unless the admin chooses English', async () => {
    userModel.findByEmail.mockResolvedValue(undefined);
    userModel.create.mockImplementation(async (data) => ({ id: 9, ...data }));

    await userService.createUser(ADMIN, { ...NEW, language: 'en' });

    expect(userModel.create.mock.calls[0][0]).toMatchObject({ language: 'en' });
  });

  it('refuses an email already used (409)', async () => {
    userModel.findByEmail.mockResolvedValue(user(2, 'viewer'));

    await expect(userService.createUser(ADMIN, NEW)).rejects.toMatchObject({ status: 409, message: 'Cet email est déjà utilisé.' });
    expect(userModel.create).not.toHaveBeenCalled();
  });

  it('refuses the import delegation for a role other than supervisor (400)', async () => {
    userModel.findByEmail.mockResolvedValue(undefined);

    await expect(userService.createUser(ADMIN, { ...NEW, can_import: true })).rejects.toMatchObject({
      status: 400,
      message: "La délégation de l'import Excel est réservée aux supervisors.",
    });
  });

  it('accepts the delegation for a supervisor', async () => {
    userModel.findByEmail.mockResolvedValue(undefined);
    userModel.create.mockImplementation(async (data) => ({ id: 9, ...data }));

    await userService.createUser(ADMIN, { ...NEW, role: 'supervisor', can_import: true });

    expect(userModel.create).toHaveBeenCalledWith(expect.objectContaining({ role: 'supervisor', can_import: true }), 'trx');
  });
});

describe('updateUser', () => {
  it('returns null for an unknown account', async () => {
    userModel.findById.mockResolvedValue(undefined);

    await expect(userService.updateUser(ADMIN, 99, { full_name: 'X' })).resolves.toBeNull();
    expect(userModel.update).not.toHaveBeenCalled();
  });

  it('applies the change at once: the account is reloaded on its next request', async () => {
    userModel.findById.mockResolvedValue(user(4, 'operator'));
    userModel.update.mockResolvedValue(user(4, 'viewer'));

    await expect(userService.updateUser(ADMIN, 4, { role: 'viewer' })).resolves.toMatchObject({ role: 'viewer' });
    expect(invalidateUser).toHaveBeenCalledWith(4);
  });

  it('logs the before/after of the changed fields only, in the same transaction', async () => {
    userModel.findById.mockResolvedValue(user(3, 'supervisor', { can_import: true, full_name: 'Ancien Nom' }));
    userModel.update.mockResolvedValue(user(3, 'operator'));

    await userService.updateUser(ADMIN, 3, { role: 'operator' });

    expect(audit.log).toHaveBeenCalledWith(
      {
        userId: 1,
        action: 'user.update',
        resource: 'users',
        resourceId: 3,
        details: { before: { role: 'supervisor', can_import: true }, after: { role: 'operator', can_import: false } },
      },
      'trx'
    );
  });

  it('removes the import delegation when a supervisor changes role', async () => {
    userModel.findById.mockResolvedValue(user(3, 'supervisor', { can_import: true }));
    userModel.update.mockResolvedValue(user(3, 'operator'));

    await userService.updateUser(ADMIN, 3, { role: 'operator' });

    expect(userModel.update).toHaveBeenCalledWith(3, { role: 'operator', can_import: false }, 'trx');
  });

  it('refuses to delegate the import to someone who is not (or no longer) a supervisor (400)', async () => {
    userModel.findById.mockResolvedValue(user(4, 'operator'));
    await expect(userService.updateUser(ADMIN, 4, { can_import: true })).rejects.toMatchObject({ status: 400 });

    userModel.findById.mockResolvedValue(user(3, 'supervisor'));
    await expect(userService.updateUser(ADMIN, 3, { role: 'viewer', can_import: true })).rejects.toMatchObject({ status: 400 });
    expect(userModel.update).not.toHaveBeenCalled();
  });

  it('grants the delegation to a supervisor', async () => {
    userModel.findById.mockResolvedValue(user(3, 'supervisor'));
    userModel.update.mockResolvedValue(user(3, 'supervisor', { can_import: true }));

    await userService.updateUser(ADMIN, 3, { can_import: true });

    expect(userModel.update).toHaveBeenCalledWith(3, { can_import: true }, 'trx');
  });

  it('an admin can neither deactivate nor change the role of their own account (409)', async () => {
    userModel.findById.mockResolvedValue(ADMIN);

    await expect(userService.updateUser(ADMIN, 1, { is_active: false })).rejects.toMatchObject({
      status: 409,
      message: 'Vous ne pouvez pas désactiver votre propre compte.',
    });
    await expect(userService.updateUser(ADMIN, 1, { role: 'viewer' })).rejects.toMatchObject({
      status: 409,
      message: 'Vous ne pouvez pas modifier votre propre rôle.',
    });
    expect(userModel.update).not.toHaveBeenCalled();
  });

  it('an admin can still rename their own account', async () => {
    userModel.findById.mockResolvedValue(ADMIN);
    userModel.update.mockResolvedValue({ ...ADMIN, full_name: 'Nouveau Nom' });

    await expect(userService.updateUser(ADMIN, 1, { full_name: 'Nouveau Nom' })).resolves.toMatchObject({ full_name: 'Nouveau Nom' });
  });

  describe('dernier administrateur actif', () => {
    it('refuses to demote or deactivate the last active admin (409), checked under lock', async () => {
      userModel.findById.mockResolvedValue(user(5, 'admin'));
      userModel.lockActiveAdmins.mockResolvedValue([5]);

      await expect(userService.updateUser(ADMIN, 5, { role: 'supervisor' })).rejects.toMatchObject({
        status: 409,
        message: "Impossible : c'est le dernier administrateur actif.",
      });
      await expect(userService.updateUser(ADMIN, 5, { is_active: false })).rejects.toMatchObject({ status: 409 });
      expect(userModel.lockActiveAdmins).toHaveBeenCalledWith('trx');
      expect(db.transaction).toHaveBeenCalled();
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it('allows it when another active admin remains', async () => {
      userModel.findById.mockResolvedValue(user(5, 'admin'));
      userModel.lockActiveAdmins.mockResolvedValue([1, 5]);
      userModel.update.mockResolvedValue(user(5, 'supervisor'));

      await expect(userService.updateUser(ADMIN, 5, { role: 'supervisor' })).resolves.toMatchObject({ role: 'supervisor' });
    });

    it('does not lock anything for a change that keeps an active admin', async () => {
      userModel.findById.mockResolvedValue(user(4, 'operator'));
      userModel.update.mockResolvedValue(user(4, 'viewer'));

      await userService.updateUser(ADMIN, 4, { role: 'viewer' });

      expect(userModel.lockActiveAdmins).not.toHaveBeenCalled();
    });
  });
});

describe('resetPassword', () => {
  it('sets a new temporary password and forces a change at next login', async () => {
    userModel.findById.mockResolvedValue(user(4, 'operator'));
    userModel.update.mockResolvedValue(user(4, 'operator', { must_change_password: true }));

    await userService.resetPassword(ADMIN, 4, 'Temporaire-2026');

    expect(userModel.update).toHaveBeenCalledWith(4, { password_hash: 'hash(Temporaire-2026)', must_change_password: true }, 'trx');
    expect(audit.log).toHaveBeenCalledWith({ userId: 1, action: 'user.password_reset', resource: 'users', resourceId: 4 }, 'trx');
    expect(invalidateUser).toHaveBeenCalledWith(4);
  });

  it('returns null for an unknown account', async () => {
    userModel.findById.mockResolvedValue(undefined);

    await expect(userService.resetPassword(ADMIN, 99, 'Temporaire-2026')).resolves.toBeNull();
  });
});

describe('updateProfile', () => {
  it('lets a user rename themselves, logged with before/after, applied at once', async () => {
    userModel.update.mockResolvedValue(user(4, 'operator', { full_name: 'Nouveau Nom' }));

    const result = await userService.updateProfile(user(4, 'operator', { full_name: 'Ancien Nom' }), { full_name: 'Nouveau Nom' });

    expect(result).toMatchObject({ full_name: 'Nouveau Nom' });
    expect(userModel.update).toHaveBeenCalledWith(4, { full_name: 'Nouveau Nom' }, 'trx');
    expect(audit.log).toHaveBeenCalledWith(
      {
        userId: 4,
        action: 'user.profile_update',
        resource: 'users',
        resourceId: 4,
        details: { before: { full_name: 'Ancien Nom' }, after: { full_name: 'Nouveau Nom' } },
      },
      'trx'
    );
    expect(invalidateUser).toHaveBeenCalledWith(4);
  });

  it('lets a user choose their language, logged with before/after, applied at once', async () => {
    userModel.update.mockResolvedValue(user(4, 'operator', { language: 'en' }));

    const result = await userService.updateProfile(user(4, 'operator', { language: 'fr' }), { language: 'en' });

    expect(result).toMatchObject({ language: 'en' });
    expect(userModel.update).toHaveBeenCalledWith(4, { language: 'en' }, 'trx');
    expect(audit.log).toHaveBeenCalledWith(
      { userId: 4, action: 'user.profile_update', resource: 'users', resourceId: 4, details: { before: { language: 'fr' }, after: { language: 'en' } } },
      'trx'
    );
    // Le compte est relu à la requête suivante : la langue s'applique aux messages du serveur tout de suite.
    expect(invalidateUser).toHaveBeenCalledWith(4);
  });

  it('changes the name and the language together, and logs only what changed', async () => {
    userModel.update.mockResolvedValue(user(4, 'operator'));

    await userService.updateProfile(user(4, 'operator', { full_name: 'A B', language: 'fr' }), { full_name: 'C D', language: 'en' });

    expect(userModel.update).toHaveBeenCalledWith(4, { full_name: 'C D', language: 'en' }, 'trx');
    expect(audit.log.mock.calls[0][0].details).toEqual({ before: { full_name: 'A B', language: 'fr' }, after: { full_name: 'C D', language: 'en' } });
  });

  it('writes nothing when the language is unchanged', async () => {
    const current = user(4, 'operator', { language: 'en' });

    await expect(userService.updateProfile(current, { language: 'en' })).resolves.toEqual(current);
    expect(userModel.update).not.toHaveBeenCalled();
  });

  it('only ever changes the name and the language: role, status or delegation are ignored', async () => {
    userModel.update.mockResolvedValue(user(4, 'operator'));

    await userService.updateProfile(user(4, 'operator', { full_name: 'A B' }), { full_name: 'C D', role: 'admin', is_active: true, can_import: true });

    expect(userModel.update).toHaveBeenCalledWith(4, { full_name: 'C D' }, 'trx');
  });

  it('writes nothing when the name is unchanged', async () => {
    const current = user(4, 'operator', { full_name: 'Même Nom' });

    await expect(userService.updateProfile(current, { full_name: 'Même Nom' })).resolves.toEqual(current);
    expect(userModel.update).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });
});

describe('changePassword', () => {
  it('checks the current password, stores the new hash and lifts the obligation', async () => {
    userModel.findPasswordHash.mockResolvedValue('hash-actuel');
    comparePassword.mockResolvedValue(true);
    userModel.update.mockResolvedValue(user(4, 'operator', { must_change_password: false }));

    const result = await userService.changePassword(user(4, 'operator'), 'Ancien-mot-2026', 'Nouveau-mot-2026');

    expect(comparePassword).toHaveBeenCalledWith('Ancien-mot-2026', 'hash-actuel');
    expect(userModel.update).toHaveBeenCalledWith(4, { password_hash: 'hash(Nouveau-mot-2026)', must_change_password: false }, 'trx');
    expect(audit.log).toHaveBeenCalledWith({ userId: 4, action: 'user.password_change', resource: 'users', resourceId: 4 }, 'trx');
    expect(invalidateUser).toHaveBeenCalledWith(4);
    // Les autres sessions tombent ; celle qui vient de changer le mot de passe reçoit un jeton à jour.
    expect(result.token).toBe('jeton(4,hash(Nouveau-mot-2026))');
    expect(result.user).toMatchObject({ id: 4 });
    expect(result.user).not.toHaveProperty('password_hash');
    expect(generateToken).toHaveBeenCalledTimes(1);
  });

  it('refuses a wrong current password (400), without changing anything', async () => {
    userModel.findPasswordHash.mockResolvedValue('hash-actuel');
    comparePassword.mockResolvedValue(false);

    await expect(userService.changePassword(user(4, 'operator'), 'faux', 'Nouveau-mot-2026')).rejects.toMatchObject({
      status: 400,
      message: 'Le mot de passe actuel est incorrect.',
    });
    expect(userModel.update).not.toHaveBeenCalled();
  });
});

describe('listUsers / getUser', () => {
  it('delegates to the model', async () => {
    userModel.findAll.mockResolvedValue({ data: [], pagination: {} });
    userModel.findById.mockResolvedValue(user(4, 'viewer'));

    await expect(userService.listUsers({ role: 'viewer' })).resolves.toEqual({ data: [], pagination: {} });
    await expect(userService.getUser(4)).resolves.toMatchObject({ id: 4 });
    expect(userModel.findAll).toHaveBeenCalledWith({ role: 'viewer' });
  });
});

describe('changement d’adresse e-mail', () => {
  describe('par un administrateur (updateUser)', () => {
    it('changes the email, refuses an address used by another account (409) and logs before/after', async () => {
      userModel.findById.mockResolvedValue(user(7, 'operator'));
      userModel.findByEmail.mockResolvedValue(undefined);
      userModel.update.mockResolvedValue(user(7, 'operator', { email: 'nouveau@example.com' }));

      await userService.updateUser(ADMIN, 7, { email: 'nouveau@example.com' });

      expect(userModel.update).toHaveBeenCalledWith(7, { email: 'nouveau@example.com' }, 'trx');
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 1,
          action: 'user.update',
          resourceId: 7,
          details: { before: { email: 'compte7@example.com' }, after: { email: 'nouveau@example.com' } },
        }),
        'trx'
      );
      expect(invalidateUser).toHaveBeenCalledWith(7);
    });

    it('refuses an email already used by someone else (409), without writing', async () => {
      userModel.findById.mockResolvedValue(user(7, 'operator'));
      userModel.findByEmail.mockResolvedValue(user(8, 'viewer', { email: 'pris@example.com' }));

      await expect(userService.updateUser(ADMIN, 7, { email: 'pris@example.com' })).rejects.toMatchObject({
        status: 409,
        message: 'Cet email est déjà utilisé.',
      });
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it('does not count the account itself as a duplicate, and writes nothing when the address is unchanged', async () => {
      userModel.findById.mockResolvedValue(user(7, 'operator'));
      userModel.findByEmail.mockResolvedValue(user(7, 'operator'));

      const result = await userService.updateUser(ADMIN, 7, { email: 'compte7@example.com' });

      expect(result).toMatchObject({ id: 7 });
      expect(userModel.update).not.toHaveBeenCalled();
      expect(audit.log).not.toHaveBeenCalled();
    });

    it('turns a unique-index race (23505) into the same 409', async () => {
      userModel.findById.mockResolvedValue(user(7, 'operator'));
      userModel.findByEmail.mockResolvedValue(undefined);
      userModel.update.mockRejectedValue(Object.assign(new Error('duplicate key'), { code: '23505' }));

      await expect(userService.updateUser(ADMIN, 7, { email: 'course@example.com' })).rejects.toMatchObject({ status: 409 });
    });
  });

  describe('par l’utilisateur lui-même (updateProfile)', () => {
    const ME = user(4, 'operator', { full_name: 'Awa Ndiaye' });

    it('checks the current password, then changes the email and logs it without any password', async () => {
      userModel.findPasswordHash.mockResolvedValue('hash-actuel');
      comparePassword.mockResolvedValue(true);
      userModel.findByEmail.mockResolvedValue(undefined);
      userModel.update.mockResolvedValue({ ...ME, email: 'awa@example.com' });

      const result = await userService.updateProfile(ME, { email: 'awa@example.com', current_password: 'Mon-mot-de-passe-2026' });

      expect(comparePassword).toHaveBeenCalledWith('Mon-mot-de-passe-2026', 'hash-actuel');
      expect(result).toMatchObject({ email: 'awa@example.com' });
      expect(userModel.update).toHaveBeenCalledWith(4, { email: 'awa@example.com' }, 'trx');
      const logged = audit.log.mock.calls[0][0];
      expect(logged).toMatchObject({
        userId: 4,
        action: 'user.profile_update',
        details: { before: { email: 'compte4@example.com' }, after: { email: 'awa@example.com' } },
      });
      expect(JSON.stringify(logged)).not.toContain('Mon-mot-de-passe');
      expect(invalidateUser).toHaveBeenCalledWith(4);
    });

    it('refuses a wrong current password (400) and changes nothing', async () => {
      userModel.findPasswordHash.mockResolvedValue('hash-actuel');
      comparePassword.mockResolvedValue(false);

      await expect(userService.updateProfile(ME, { email: 'awa@example.com', current_password: 'mauvais' })).rejects.toMatchObject({
        status: 400,
        message: 'Le mot de passe actuel est incorrect.',
      });
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it('refuses an address already used by another account (409), after the password is checked', async () => {
      userModel.findPasswordHash.mockResolvedValue('hash-actuel');
      comparePassword.mockResolvedValue(true);
      userModel.findByEmail.mockResolvedValue(user(9, 'viewer', { email: 'pris@example.com' }));

      await expect(userService.updateProfile(ME, { email: 'pris@example.com', current_password: 'ok' })).rejects.toMatchObject({ status: 409 });
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it('asks for no password and writes nothing when the address is the current one', async () => {
      const result = await userService.updateProfile(ME, { email: 'COMPTE4@example.com', current_password: 'peu importe' });

      expect(result).toBe(ME);
      expect(comparePassword).not.toHaveBeenCalled();
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it('changes the name without asking for the password', async () => {
      userModel.update.mockResolvedValue({ ...ME, full_name: 'Awa N.' });

      await userService.updateProfile(ME, { full_name: 'Awa N.' });

      expect(comparePassword).not.toHaveBeenCalled();
      expect(userModel.update).toHaveBeenCalledWith(4, { full_name: 'Awa N.' }, 'trx');
    });
  });
});
