// Tests HTTP de bout en bout (Express réel, JWT réel) des modules auth, bookings
// et containers. Les models sont simulés : aucune connexion à la base.
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () => jest.fn(() => {
  throw new Error('Accès base inattendu dans un test HTTP');
}));
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({ findByEmail: jest.fn(), findById: jest.fn(), create: jest.fn() }));
jest.mock('../models/bookingModel', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  getStats: jest.fn(),
  listShippingCompanies: jest.fn(),
}));
jest.mock('../models/containerModel', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  markAsProcessed: jest.fn(),
  getMovements: jest.fn(),
}));

const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../app');
const { generateToken } = require('../services/authService');
const userModel = require('../models/userModel');
const bookingModel = require('../models/bookingModel');
const containerModel = require('../models/containerModel');

const asAdmin = `Bearer ${generateToken({ id: 1, email: 'admin@example.com', role: 'admin' })}`;
const asOperator = `Bearer ${generateToken({ id: 2, email: 'operateur@example.com', role: 'operator' })}`;

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function pgError(code, message) {
  return Object.assign(new Error(message), { code });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  console.error.mockRestore();
});

describe('Auth', () => {
  let passwordHash;

  beforeAll(async () => {
    passwordHash = await bcrypt.hash('MotDePasse-Test-1', 4);
  });

  it('login : renvoie un token et un utilisateur sans password_hash', async () => {
    userModel.findByEmail.mockResolvedValue({ id: 2, email: 'operateur@example.com', role: 'operator', password_hash: passwordHash });

    const res = await request(app).post('/api/auth/login').send({ email: 'operateur@example.com', password: 'MotDePasse-Test-1' });

    expect(res.status).toBe(200);
    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user).toEqual({ id: 2, email: 'operateur@example.com', role: 'operator' });
    expect(JSON.stringify(res.body)).not.toContain('password_hash');
  });

  it('login : même message 401 pour un email inconnu et un mauvais mot de passe', async () => {
    userModel.findByEmail.mockResolvedValueOnce(undefined);
    const unknown = await request(app).post('/api/auth/login').send({ email: 'inconnu@example.com', password: 'x' });

    userModel.findByEmail.mockResolvedValueOnce({ id: 2, password_hash: passwordHash });
    const wrong = await request(app).post('/api/auth/login').send({ email: 'operateur@example.com', password: 'mauvais' });

    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.error).toBe('Email ou mot de passe incorrect.');
    expect(wrong.body.error).toBe(unknown.body.error);
  });

  it('login : 400 en français si le payload est invalide, sans interroger la base', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'pas-un-email' });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("L'email doit être une adresse valide.");
    expect(res.body.error).toContain('Le mot de passe est requis.');
    expect(userModel.findByEmail).not.toHaveBeenCalled();
  });

  it('register : ignore un rôle envoyé par le client (toujours operator)', async () => {
    userModel.findByEmail.mockResolvedValue(undefined);
    userModel.create.mockImplementation(async (data) => ({ id: 3, ...data }));

    const res = await request(app)
      .post('/api/auth/register')
      .send({ full_name: 'Test Exemple', email: 'nouveau@example.com', password: 'MotDePasse-Test-1', role: 'admin' });

    expect(res.status).toBe(201);
    expect(res.body.data.role).toBe('operator');
    expect(userModel.create).toHaveBeenCalledWith(expect.objectContaining({ role: 'operator' }));
    expect(userModel.create.mock.calls[0][0]).not.toHaveProperty('password');
    expect(JSON.stringify(res.body)).not.toContain('password_hash');
  });

  it('register : 409 si l\'email existe déjà', async () => {
    userModel.findByEmail.mockResolvedValue({ id: 2 });

    const res = await request(app)
      .post('/api/auth/register')
      .send({ full_name: 'Test Exemple', email: 'operateur@example.com', password: 'MotDePasse-Test-1' });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Cet email est déjà utilisé.');
  });

  it('me : 401 sans token, avec un token mal formé ou signé avec un autre secret', async () => {
    const jwt = require('jsonwebtoken');
    const forged = jwt.sign({ id: 1, role: 'admin' }, 'autre-secret');

    const responses = await Promise.all([
      request(app).get('/api/auth/me'),
      request(app).get('/api/auth/me').set('Authorization', 'Token abc'),
      request(app).get('/api/auth/me').set('Authorization', `Bearer ${forged}`),
    ]);

    expect(responses.map((r) => r.status)).toEqual([401, 401, 401]);
    expect(responses[2].body.error).toBe('Token invalide ou expiré.');
    expect(userModel.findById).not.toHaveBeenCalled();
  });

  it('me : renvoie l\'utilisateur du token', async () => {
    userModel.findById.mockResolvedValue({ id: 1, email: 'admin@example.com', role: 'admin' });

    const res = await request(app).get('/api/auth/me').set('Authorization', asAdmin);

    expect(res.status).toBe(200);
    expect(userModel.findById).toHaveBeenCalledWith(1);
  });
});

describe('Bookings', () => {
  it('liste : 401 sans authentification', async () => {
    const res = await request(app).get('/api/bookings');

    expect(res.status).toBe(401);
    expect(bookingModel.findAll).not.toHaveBeenCalled();
  });

  it('liste : transmet les filtres validés et la pagination par défaut', async () => {
    bookingModel.findAll.mockResolvedValue({ data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });

    const res = await request(app).get('/api/bookings?status=retard').set('Authorization', asOperator);

    expect(res.status).toBe(200);
    expect(bookingModel.findAll).toHaveBeenCalledWith(expect.objectContaining({ status: 'retard', page: 1, limit: 20 }));
    expect(res.body.data).toEqual({ bookings: [], pagination: expect.any(Object) });
  });

  it('liste : 400 pour un statut inconnu', async () => {
    const res = await request(app).get('/api/bookings?status=termine').set('Authorization', asOperator);

    expect(res.status).toBe(400);
    expect(bookingModel.findAll).not.toHaveBeenCalled();
  });

  it('/shipping-companies n\'est pas intercepté par la validation de :id', async () => {
    bookingModel.listShippingCompanies.mockResolvedValue(['MAERSK', 'MSC']);

    const res = await request(app).get('/api/bookings/shipping-companies').set('Authorization', asOperator);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(['MAERSK', 'MSC']);
  });

  it('détail : 400 pour un identifiant non numérique (pas d\'erreur SQL brute)', async () => {
    const res = await request(app).get('/api/bookings/abc').set('Authorization', asOperator);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("L'identifiant doit être un nombre.");
    expect(bookingModel.findById).not.toHaveBeenCalled();
  });

  it('détail : 404 pour un booking inexistant', async () => {
    bookingModel.findById.mockResolvedValue(null);

    const res = await request(app).get('/api/bookings/999999').set('Authorization', asOperator);

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Réservation introuvable.');
  });

  it('stats : 404 pour un booking inexistant ou supprimé', async () => {
    bookingModel.getStats.mockResolvedValue([]);

    const res = await request(app).get('/api/bookings/999999/stats').set('Authorization', asOperator);

    expect(res.status).toBe(404);
  });

  const NEW_BOOKING = { booking_number: 'BK9900001', shipping_company: 'MAERSK', client_id: 5, start_date: '2026-10-01' };

  it('création : 403 pour un opérateur', async () => {
    const res = await request(app).post('/api/bookings').set('Authorization', asOperator).send(NEW_BOOKING);

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Accès refusé : permissions insuffisantes.');
    expect(bookingModel.create).not.toHaveBeenCalled();
  });

  it('création : 201 pour un administrateur', async () => {
    bookingModel.create.mockResolvedValue({ id: 10, ...NEW_BOOKING, status: 'en_cours' });

    const res = await request(app).post('/api/bookings').set('Authorization', asAdmin).send(NEW_BOOKING);

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ id: 10, status: 'en_cours' });
  });

  it('création : le statut ne peut pas être saisi (400)', async () => {
    const res = await request(app).post('/api/bookings').set('Authorization', asAdmin).send({ ...NEW_BOOKING, status: 'cloture' });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Le statut est calculé automatiquement');
    expect(bookingModel.create).not.toHaveBeenCalled();
  });

  it('création : relaie le 409 (numéro déjà utilisé) et le 404 (client inconnu) du model', async () => {
    bookingModel.create.mockRejectedValueOnce(httpError(409, 'Le numéro de booking "BK9900001" est déjà utilisé.'));
    const duplicate = await request(app).post('/api/bookings').set('Authorization', asAdmin).send(NEW_BOOKING);

    bookingModel.create.mockRejectedValueOnce(httpError(404, "Le client #5 n'existe pas."));
    const unknownClient = await request(app).post('/api/bookings').set('Authorization', asAdmin).send(NEW_BOOKING);

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toBe('Le numéro de booking "BK9900001" est déjà utilisé.');
    expect(unknownClient.status).toBe(404);
  });

  it('modification : 404 si le booking n\'existe pas', async () => {
    bookingModel.update.mockResolvedValue(null);

    const res = await request(app).put('/api/bookings/999999').set('Authorization', asAdmin).send({ shipping_company: 'MSC' });

    expect(res.status).toBe(404);
  });

  it('suppression : 204 sans corps', async () => {
    bookingModel.remove.mockResolvedValue({ id: 10 });

    const res = await request(app).delete('/api/bookings/10').set('Authorization', asAdmin);

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
  });

  it('suppression : 409 tant que des conteneurs ne sont pas traités', async () => {
    bookingModel.remove.mockRejectedValue(httpError(409, 'Impossible de supprimer cette réservation : 2 conteneur(s) non traité(s).'));

    const res = await request(app).delete('/api/bookings/10').set('Authorization', asAdmin);

    expect(res.status).toBe(409);
    expect(res.body.error).toContain('2 conteneur(s) non traité(s)');
  });

  it('erreur inattendue : 500 générique, jamais le message SQL', async () => {
    bookingModel.findAll.mockRejectedValue(new Error('relation "bookings" does not exist'));

    const res = await request(app).get('/api/bookings').set('Authorization', asOperator);

    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Erreur interne du serveur.');
    expect(JSON.stringify(res.body)).not.toContain('relation');
  });

  it('violation de contrainte PostgreSQL : message français, pas de détail SQL', async () => {
    bookingModel.update.mockRejectedValue(pgError('23505', 'duplicate key value violates unique constraint "bookings_booking_number_unique"'));

    const res = await request(app).put('/api/bookings/10').set('Authorization', asAdmin).send({ booking_number: 'BK9900002' });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Cette valeur existe déjà.');
  });
});

describe('Containers', () => {
  const NEW_CONTAINER = { container_number: 'TEST0000001', type: '40FT', state: 'PLEIN', booking_id: 10 };

  it('liste : 401 sans authentification', async () => {
    const res = await request(app).get('/api/containers');

    expect(res.status).toBe(401);
  });

  it('liste : convertit is_processed en booléen', async () => {
    containerModel.findAll.mockResolvedValue({ data: [], pagination: {} });

    const res = await request(app).get('/api/containers?is_processed=false&booking_id=10').set('Authorization', asOperator);

    expect(res.status).toBe(200);
    expect(containerModel.findAll).toHaveBeenCalledWith(expect.objectContaining({ is_processed: false, booking_id: 10 }));
  });

  it('création : 400 pour un type ou un état invalide', async () => {
    const res = await request(app)
      .post('/api/containers')
      .set('Authorization', asAdmin)
      .send({ ...NEW_CONTAINER, type: '45FT', state: 'MOITIE' });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Le type doit être 40FT, 20FT ou 10FT.');
    expect(res.body.error).toContain("L'état doit être PLEIN ou VIDE.");
    expect(containerModel.create).not.toHaveBeenCalled();
  });

  it('création : 403 pour un opérateur', async () => {
    const res = await request(app).post('/api/containers').set('Authorization', asOperator).send(NEW_CONTAINER);

    expect(res.status).toBe(403);
  });

  it('création : 409 pour un numéro déjà utilisé, 404 pour un booking inexistant', async () => {
    containerModel.create.mockRejectedValueOnce(httpError(409, 'Le numéro de conteneur "TEST0000001" est déjà utilisé.'));
    const duplicate = await request(app).post('/api/containers').set('Authorization', asAdmin).send(NEW_CONTAINER);

    containerModel.create.mockRejectedValueOnce(httpError(404, "Le booking #10 n'existe pas."));
    const unknownBooking = await request(app).post('/api/containers').set('Authorization', asAdmin).send(NEW_CONTAINER);

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toBe('Le numéro de conteneur "TEST0000001" est déjà utilisé.');
    expect(unknownBooking.status).toBe(404);
    expect(unknownBooking.body.error).toBe("Le booking #10 n'existe pas.");
  });

  it('marquer traité : ignore une date fournie par le client (pas d\'antidatage)', async () => {
    containerModel.markAsProcessed.mockResolvedValue({ id: 5, is_processed: true });

    const res = await request(app)
      .post('/api/containers/5/mark-processed')
      .set('Authorization', asAdmin)
      .send({ vehicle_id: 7, processed_at: '2020-01-01T00:00:00Z' });

    expect(res.status).toBe(200);
    expect(containerModel.markAsProcessed).toHaveBeenCalledWith('5', { vehicle_id: 7 });
  });

  it('marquer traité : 403 pour un opérateur, 404 si inconnu, 409 si déjà traité', async () => {
    const forbidden = await request(app).post('/api/containers/5/mark-processed').set('Authorization', asOperator).send({});

    containerModel.markAsProcessed.mockResolvedValueOnce(null);
    const missing = await request(app).post('/api/containers/999999/mark-processed').set('Authorization', asAdmin).send({});

    containerModel.markAsProcessed.mockRejectedValueOnce(httpError(409, 'Ce conteneur est déjà marqué comme traité.'));
    const already = await request(app).post('/api/containers/5/mark-processed').set('Authorization', asAdmin).send({});

    expect([forbidden.status, missing.status, already.status]).toEqual([403, 404, 409]);
    expect(missing.body.error).toBe('Conteneur introuvable.');
  });

  it('mouvements : 400 pour un identifiant négatif', async () => {
    const res = await request(app).get('/api/containers/-1/movements').set('Authorization', asOperator);

    expect(res.status).toBe(400);
    expect(containerModel.getMovements).not.toHaveBeenCalled();
  });
});

describe('Routes inconnues', () => {
  it('404 en français', async () => {
    const res = await request(app).get('/api/inexistant');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, data: null, error: 'Route introuvable : GET /api/inexistant' });
  });
});
