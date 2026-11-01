// Gestion des comptes, de bout en bout : routes → validation → userService → userModel
// (simulé). Les règles fines du service sont testées dans userService.test.js.
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () => {
  const db = jest.fn(() => {
    throw new Error('Accès base inattendu');
  });
  db.transaction = jest.fn((callback) => callback('trx'));
  return db;
});
// Journal d'audit : l'action s'exécute avec une transaction factice « trx ».
jest.mock('../services/auditService', () => ({
  record: jest.fn(async (req, spec, work) => work('trx')),
  logSafely: jest.fn(async () => {}),
  log: jest.fn(async () => {}),
}));
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({
  findAll: jest.fn(),
  getStats: jest.fn(),
  findById: jest.fn(),
  findByEmail: jest.fn(),
  findPasswordHash: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  lockActiveAdmins: jest.fn(),
}));

const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../app');
const userModel = require('../models/userModel');
const { generateToken } = require('../services/authService');
const { clearUserCache } = require('../services/currentUserService');

const account = (id, role, extra = {}) => ({
  id,
  email: `compte${id}@example.com`,
  full_name: 'Test Exemple',
  role,
  is_active: true,
  can_import: false,
  must_change_password: false,
  ...extra,
});
let ACCOUNTS;
const token = (id) => `Bearer ${generateToken({ id, email: 'x@example.com', role: 'admin' })}`;
const asAdmin = token(1);
const asSupervisor = token(2);
const asOperator = token(3);
const asNewcomer = token(4);

beforeEach(() => {
  jest.clearAllMocks();
  clearUserCache();
  ACCOUNTS = {
    1: account(1, 'admin'),
    2: account(2, 'supervisor'),
    3: account(3, 'operator'),
    4: account(4, 'viewer', { must_change_password: true }),
  };
  userModel.findById.mockImplementation(async (id) => ACCOUNTS[id]);
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  console.error.mockRestore();
});

const NEW = { full_name: 'Test Exemple', email: 'Nouveau@Example.com', role: 'viewer', temporary_password: 'Temporaire-2026' };

describe('POST /users', () => {
  it('l\'admin crée un compte : 201, e-mail en minuscules, mot de passe à changer, aucun secret renvoyé', async () => {
    userModel.findByEmail.mockResolvedValue(undefined);
    userModel.create.mockImplementation(async ({ password_hash, ...data }) => ({ id: 9, ...data }));

    const res = await request(app).post('/api/users').set('Authorization', asAdmin).send(NEW);

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ id: 9, email: 'nouveau@example.com', role: 'viewer', must_change_password: true });
    const stored = userModel.create.mock.calls[0][0];
    expect(await bcrypt.compare('Temporaire-2026', stored.password_hash)).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/Temporaire-2026|password_hash/);
  });

  it('refusé au supervisor (403) et validé avant tout accès à la base (400)', async () => {
    const supervisor = await request(app).post('/api/users').set('Authorization', asSupervisor).send(NEW);
    const invalid = await request(app).post('/api/users').set('Authorization', asAdmin).send({ ...NEW, role: 'superadmin' });

    expect(supervisor.status).toBe(403);
    expect(invalid.status).toBe(400);
    expect(invalid.body.error).toBe('Le rôle doit être admin, supervisor, operator ou viewer.');
    expect(userModel.create).not.toHaveBeenCalled();
  });

  it('409 si l\'e-mail est déjà utilisé', async () => {
    userModel.findByEmail.mockResolvedValue(account(7, 'viewer'));

    const res = await request(app).post('/api/users').set('Authorization', asAdmin).send(NEW);

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Cet email est déjà utilisé.');
  });
});

describe('GET /users', () => {
  it('l\'admin et le supervisor lisent la liste, l\'operator non', async () => {
    userModel.findAll.mockResolvedValue({ data: [account(3, 'operator')], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } });

    const admin = await request(app).get('/api/users?role=operator').set('Authorization', asAdmin);
    const supervisor = await request(app).get('/api/users').set('Authorization', asSupervisor);
    const operator = await request(app).get('/api/users').set('Authorization', asOperator);

    expect([admin.status, supervisor.status, operator.status]).toEqual([200, 200, 403]);
    expect(admin.body.data).toEqual({ users: [account(3, 'operator')], pagination: expect.any(Object) });
    expect(userModel.findAll).toHaveBeenCalledWith({ role: 'operator', page: 1, limit: 10 });
  });

  it('cherche un nom ou un e-mail et filtre les mots de passe temporaires', async () => {
    userModel.findAll.mockResolvedValue({ data: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } });

    const res = await request(app).get('/api/users?search=%20awa%20&must_change_password=true&limit=20').set('Authorization', asAdmin);

    expect(res.status).toBe(200);
    expect(userModel.findAll).toHaveBeenCalledWith({ search: 'awa', must_change_password: true, page: 1, limit: 20 });
  });

  it('GET /users/stats : indicateurs des cartes, pour qui lit les comptes (route avant /:id)', async () => {
    const stats = { total: 9, active: 8, inactive: 1, temporary_password: 2, import_delegated: 1, by_role: { admin: 2, supervisor: 0, operator: 6, viewer: 1 } };
    userModel.getStats.mockResolvedValue(stats);

    const admin = await request(app).get('/api/users/stats').set('Authorization', asAdmin);
    const operator = await request(app).get('/api/users/stats').set('Authorization', asOperator);

    expect([admin.status, operator.status]).toEqual([200, 403]);
    expect(admin.body.data).toEqual(stats);
    expect(userModel.findById).not.toHaveBeenCalledWith('stats');
  });

  it('GET /users/:id : 404 pour un compte inconnu', async () => {
    const res = await request(app).get('/api/users/99').set('Authorization', asAdmin);

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Utilisateur introuvable.');
  });
});

describe('PATCH /users/:id', () => {
  it("l'admin corrige l'adresse e-mail d'un compte (200) ; invalide 400 ; déjà prise 409 ; refusé au supervisor", async () => {
    userModel.findByEmail.mockResolvedValue(undefined);
    userModel.update.mockImplementation(async (id, changes) => ({ ...ACCOUNTS[id], ...changes }));
    const patch = (who, body) => request(app).patch('/api/users/3').set('Authorization', who).send(body);

    const ok = await patch(asAdmin, { email: 'Corrige@Example.com' });
    const invalid = await patch(asAdmin, { email: 'corrige@example' });
    userModel.findByEmail.mockResolvedValue(account(2, 'supervisor', { email: 'pris@example.com' }));
    const taken = await patch(asAdmin, { email: 'pris@example.com' });
    const supervisor = await patch(asSupervisor, { email: 'autre@example.com' });

    expect(ok.status).toBe(200);
    expect(ok.body.data.email).toBe('corrige@example.com');
    expect(invalid.status).toBe(400);
    expect(invalid.body.error).toBe("L'adresse e-mail n'est pas valide.");
    expect(taken.status).toBe(409);
    expect(taken.body.error).toBe('Cet email est déjà utilisé.');
    expect(supervisor.status).toBe(403);
  });

  it('change le rôle et l\'applique dès la requête suivante (cache invalidé)', async () => {
    userModel.update.mockImplementation(async (id, changes) => {
      ACCOUNTS[id] = { ...ACCOUNTS[id], ...changes };
      return ACCOUNTS[id];
    });
    // L'operator a lu des bookings : son compte est en cache.
    await request(app).get('/api/users').set('Authorization', asOperator);

    const res = await request(app).patch('/api/users/3').set('Authorization', asAdmin).send({ role: 'viewer' });
    const after = await request(app).post('/api/containers').set('Authorization', asOperator).send({});

    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe('viewer');
    expect(after.status).toBe(403);
  });

  it('désactiver un compte le déconnecte aussitôt (401 à la requête suivante)', async () => {
    userModel.update.mockImplementation(async (id, changes) => {
      ACCOUNTS[id] = { ...ACCOUNTS[id], ...changes };
      return ACCOUNTS[id];
    });
    await request(app).get('/api/auth/me').set('Authorization', asOperator);

    await request(app).patch('/api/users/3').set('Authorization', asAdmin).send({ is_active: false });
    const after = await request(app).get('/api/auth/me').set('Authorization', asOperator);

    expect(after.status).toBe(401);
  });

  it('409 pour le dernier administrateur actif et pour son propre compte', async () => {
    ACCOUNTS[5] = account(5, 'admin');
    userModel.lockActiveAdmins.mockResolvedValue([5]);

    const last = await request(app).patch('/api/users/5').set('Authorization', asAdmin).send({ is_active: false });
    const self = await request(app).patch('/api/users/1').set('Authorization', asAdmin).send({ role: 'viewer' });

    expect([last.status, self.status]).toEqual([409, 409]);
    expect(userModel.update).not.toHaveBeenCalled();
  });

  it('400 pour une modification vide, 404 pour un compte inconnu', async () => {
    const empty = await request(app).patch('/api/users/3').set('Authorization', asAdmin).send({});
    const unknown = await request(app).patch('/api/users/99').set('Authorization', asAdmin).send({ full_name: 'Nom Inconnu' });

    expect([empty.status, unknown.status]).toEqual([400, 404]);
  });
});

describe('POST /users/:id/reset-password', () => {
  it('l\'admin définit un nouveau mot de passe temporaire', async () => {
    userModel.update.mockImplementation(async (id, changes) => ({ ...ACCOUNTS[id], must_change_password: changes.must_change_password }));

    const res = await request(app)
      .post('/api/users/3/reset-password')
      .set('Authorization', asAdmin)
      .send({ temporary_password: 'Temporaire-2026' });

    expect(res.status).toBe(200);
    expect(res.body.data.must_change_password).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/Temporaire-2026|password_hash/);
  });
});

describe('PATCH /auth/me (mon profil)', () => {
  it('chaque utilisateur, quel que soit son rôle, modifie son propre nom', async () => {
    userModel.update.mockImplementation(async (id, changes) => ({ ...ACCOUNTS[id], ...changes }));

    const res = await request(app).patch('/api/auth/me').set('Authorization', asOperator).send({ full_name: '  Nouveau Nom  ' });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: 3, full_name: 'Nouveau Nom' });
    expect(res.body.data.permissions).toEqual(expect.arrayContaining(['containers:process']));
    expect(userModel.update).toHaveBeenCalledWith(3, { full_name: 'Nouveau Nom' }, 'trx');
  });

  it('change son adresse e-mail avec le mot de passe actuel : 200, adresse normalisée, mot de passe jamais renvoyé', async () => {
    const hash = await bcrypt.hash('Mon-mot-de-passe-2026', 4);
    userModel.findPasswordHash.mockResolvedValue(hash);
    userModel.findByEmail.mockResolvedValue(undefined);
    userModel.update.mockImplementation(async (id, changes) => ({ ...ACCOUNTS[id], ...changes }));

    const res = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', asOperator)
      .send({ email: ' Awa@Example.com ', current_password: 'Mon-mot-de-passe-2026' });

    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe('awa@example.com');
    expect(userModel.update).toHaveBeenCalledWith(3, { email: 'awa@example.com' }, 'trx');
    expect(JSON.stringify(res.body)).not.toMatch(/Mon-mot-de-passe|password_hash/);
  });

  it("refuse l'adresse sans mot de passe actuel, avec un mauvais, ou invalide (400)", async () => {
    const hash = await bcrypt.hash('Mon-mot-de-passe-2026', 4);
    userModel.findPasswordHash.mockResolvedValue(hash);
    const patch = (body) => request(app).patch('/api/auth/me').set('Authorization', asOperator).send(body);

    const missing = await patch({ email: 'awa@example.com' });
    const wrong = await patch({ email: 'awa@example.com', current_password: 'mauvais-mot-de-passe' });
    const invalid = await patch({ email: 'awa@@example', current_password: 'Mon-mot-de-passe-2026' });

    expect(missing.body.error).toBe("Le mot de passe actuel est requis pour changer d'adresse e-mail.");
    expect(wrong.body.error).toBe('Le mot de passe actuel est incorrect.');
    expect(invalid.body.error).toBe("L'adresse e-mail n'est pas valide.");
    expect([missing.status, wrong.status, invalid.status]).toEqual([400, 400, 400]);
    expect(userModel.update).not.toHaveBeenCalled();
  });

  it('ne permet de changer ni son rôle ni son statut', async () => {
    const res = await request(app).patch('/api/auth/me').set('Authorization', asOperator).send({ role: 'admin', is_active: false });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Aucune modification à enregistrer.');
    expect(userModel.update).not.toHaveBeenCalled();
  });

  it('401 sans token', async () => {
    const res = await request(app).patch('/api/auth/me').send({ full_name: 'Nouveau Nom' });

    expect(res.status).toBe(401);
  });
});

describe('Mot de passe temporaire', () => {
  it('bloque les routes protégées tant qu\'il n\'est pas changé, mais laisse /auth/me', async () => {
    const blocked = await request(app).get('/api/bookings').set('Authorization', asNewcomer);
    const me = await request(app).get('/api/auth/me').set('Authorization', asNewcomer);

    expect(blocked.status).toBe(403);
    expect(blocked.body.error).toBe('Vous devez changer votre mot de passe avant de continuer.');
    expect(me.status).toBe(200);
    expect(me.body.data.must_change_password).toBe(true);
  });

  it('POST /auth/change-password lève l\'obligation et débloque l\'accès', async () => {
    userModel.findPasswordHash.mockResolvedValue(await bcrypt.hash('Temporaire-2026', 4));
    userModel.update.mockImplementation(async (id, changes) => {
      ACCOUNTS[id] = { ...ACCOUNTS[id], must_change_password: changes.must_change_password };
      return ACCOUNTS[id];
    });
    userModel.findAll.mockResolvedValue({ data: [], pagination: {} });

    const res = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', asNewcomer)
      .send({ current_password: 'Temporaire-2026', new_password: 'Mon-nouveau-2026' });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ message: 'Mot de passe modifié.', token: expect.any(String) });
    expect(await bcrypt.compare('Mon-nouveau-2026', userModel.update.mock.calls[0][1].password_hash)).toBe(true);
    // Le viewer continue avec le jeton de sa nouvelle session et accède à ce que son rôle permet (lecture).
    userModel.findPasswordHash.mockResolvedValue(userModel.update.mock.calls[0][1].password_hash);
    const asRenewed = `Bearer ${res.body.data.token}`;
    expect((await request(app).get('/api/bookings/shipping-companies').set('Authorization', asRenewed)).status).not.toBe(403);
  });

  it('400 si le mot de passe actuel est faux ; 401 sans token', async () => {
    userModel.findPasswordHash.mockResolvedValue(await bcrypt.hash('Temporaire-2026', 4));

    const wrong = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', asNewcomer)
      .send({ current_password: 'Faux-mot-2026', new_password: 'Mon-nouveau-2026' });
    const anonymous = await request(app).post('/api/auth/change-password').send({});

    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toBe('Le mot de passe actuel est incorrect.');
    expect(anonymous.status).toBe(401);
    expect(userModel.update).not.toHaveBeenCalled();
  });
});
