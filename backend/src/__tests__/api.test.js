// Tests HTTP de bout en bout (Express réel, JWT réel) des modules auth, bookings,
// containers et clients. Les models sont simulés : aucune connexion à la base.
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () => jest.fn(() => {
  throw new Error('Accès base inattendu dans un test HTTP');
}));
// Journal d'audit : l'action s'exécute avec une transaction factice « trx ».
jest.mock('../services/auditService', () => ({
  record: jest.fn(async (req, spec, work) => work('trx')),
  logSafely: jest.fn(async () => {}),
  log: jest.fn(async () => {}),
}));
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({ findByEmail: jest.fn(), findById: jest.fn(), create: jest.fn() }));
jest.mock('../models/bookingModel', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  findSnapshot: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  findForAudit: jest.fn(),
  getStats: jest.fn(),
  getListStats: jest.fn(),
  listShippingCompanies: jest.fn(),
}));
jest.mock('../services/bookingDocumentService', () => ({ extractBookingDocument: jest.fn() }));
jest.mock('../models/clientModel', () => ({
  findPaginated: jest.fn(),
  getListStats: jest.fn(),
  findDetail: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  findForAudit: jest.fn(),
}));
jest.mock('../models/containerModel', () => ({
  findAll: jest.fn(),
  getListStats: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  findForAudit: jest.fn(),
  lockById: jest.fn(),
  getMovements: jest.fn(),
  listExitDocuments: jest.fn(),
}));
// Sortie, retour, traitement et annulations : le service écrit mouvement, statut, mission et bon de sortie ;
// ses propres tests couvrent le SQL, ici on juge la route (droits, validation, réponses).
jest.mock('../services/containerExitService', () => ({
  exitContainer: jest.fn(),
  returnContainer: jest.fn(),
  markTreated: jest.fn(),
  cancelLastExit: jest.fn(),
}));
// Historique : le rapport d'un mouvement et le PDF ont leurs propres tests ; ici, la route.
jest.mock('../services/containerHistoryService', () => ({ movementReport: jest.fn(), containerHistory: jest.fn() }));
jest.mock('../services/containerHistoryPdfService', () => ({
  renderContainerHistory: jest.fn(),
  historyFileName: (container) => `historique-${container.container_number}.pdf`,
}));

const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../app');
const { generateToken } = require('../services/authService');
const userModel = require('../models/userModel');
const bookingModel = require('../models/bookingModel');
const containerModel = require('../models/containerModel');
const containerExitService = require('../services/containerExitService');
const clientModel = require('../models/clientModel');
const { extractBookingDocument } = require('../services/bookingDocumentService');
const { clearUserCache } = require('../services/currentUserService');

const asAdmin = `Bearer ${generateToken({ id: 1, email: 'admin@example.com', role: 'admin' })}`;
const asOperator = `Bearer ${generateToken({ id: 2, email: 'operateur@example.com', role: 'operator' })}`;
const asSupervisor = `Bearer ${generateToken({ id: 3, email: 'superviseur@example.com', role: 'supervisor' })}`;
const asViewer = `Bearer ${generateToken({ id: 4, email: 'lecteur@example.com', role: 'viewer' })}`;

// Comptes « en base » : authenticate relit l'utilisateur à chaque requête (le rôle du token est ignoré).
const account = (id, email, role, extra = {}) => ({
  id,
  email,
  full_name: 'Test Exemple',
  role,
  is_active: true,
  can_import: false,
  must_change_password: false,
  ...extra,
});
const ACCOUNTS = {
  1: account(1, 'admin@example.com', 'admin'),
  2: account(2, 'operateur@example.com', 'operator'),
  3: account(3, 'superviseur@example.com', 'supervisor'),
  4: account(4, 'lecteur@example.com', 'viewer'),
};

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function pgError(code, message) {
  return Object.assign(new Error(message), { code });
}

beforeEach(() => {
  jest.clearAllMocks();
  clearUserCache();
  userModel.findById.mockImplementation(async (id) => ACCOUNTS[id]);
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
    userModel.findByEmail.mockResolvedValue({ ...ACCOUNTS[2], password_hash: passwordHash });

    const res = await request(app).post('/api/auth/login').send({ email: 'operateur@example.com', password: 'MotDePasse-Test-1' });

    expect(res.status).toBe(200);
    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user).toMatchObject({ id: 2, email: 'operateur@example.com', role: 'operator', is_active: true });
    expect(res.body.data.user.permissions).toEqual(expect.arrayContaining(['bookings:read', 'containers:create']));
    expect(res.body.data.user.permissions).not.toContain('bookings:create');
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
    expect(res.body.error).toContain("L'adresse e-mail n'est pas valide.");
    expect(res.body.error).toContain('Le mot de passe est requis.');
    expect(userModel.findByEmail).not.toHaveBeenCalled();
  });

  it('register : l\'inscription publique n\'existe plus (comptes créés par un admin)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ full_name: 'Test Exemple', email: 'nouveau@example.com', password: 'MotDePasse-Test-1', role: 'admin' });

    expect(res.status).toBe(404);
    expect(userModel.create).not.toHaveBeenCalled();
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

  it('me : renvoie l\'utilisateur relu en base et ses permissions', async () => {
    const res = await request(app).get('/api/auth/me').set('Authorization', asAdmin);

    expect(res.status).toBe(200);
    expect(userModel.findById).toHaveBeenCalledWith(1);
    expect(res.body.data).toMatchObject({ id: 1, role: 'admin', is_active: true });
    expect(res.body.data.permissions).toContain('imports:create');
    expect(JSON.stringify(res.body)).not.toContain('password_hash');
  });
});

describe('Comptes relus en base', () => {
  it('un compte désactivé est refusé (401) même avec un token encore valide', async () => {
    userModel.findById.mockImplementation(async (id) => ({ ...ACCOUNTS[id], is_active: false }));

    const res = await request(app).get('/api/bookings').set('Authorization', asOperator);

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Compte désactivé ou introuvable.');
    expect(bookingModel.findAll).not.toHaveBeenCalled();
  });

  it('un compte rétrogradé perd ses droits immédiatement (le rôle du token est ignoré)', async () => {
    // Token émis quand le compte 3 était admin ; il est supervisor en base.
    const oldAdminToken = `Bearer ${generateToken({ id: 3, email: 'superviseur@example.com', role: 'admin' })}`;

    const res = await request(app).delete('/api/bookings/10').set('Authorization', oldAdminToken);

    expect(res.status).toBe(403);
    expect(bookingModel.remove).not.toHaveBeenCalled();
  });

  it('un viewer lit tout ce que la matrice lui ouvre, sans jamais écrire', async () => {
    bookingModel.findAll.mockResolvedValue({ data: [], pagination: {} });

    const read = await request(app).get('/api/bookings').set('Authorization', asViewer);
    const write = await request(app).post('/api/bookings').set('Authorization', asViewer).send({});
    const process = await request(app).post('/api/containers/5/exit').set('Authorization', asViewer).send({});

    expect(read.status).toBe(200);
    expect([write.status, process.status]).toEqual([403, 403]);
  });

  it('un supervisor ne supprime plus de booking ni de conteneur (matrice : CRU)', async () => {
    const booking = await request(app).delete('/api/bookings/10').set('Authorization', asSupervisor);
    const container = await request(app).delete('/api/containers/5').set('Authorization', asSupervisor);

    expect([booking.status, container.status]).toEqual([403, 403]);
  });

  it('import Excel : un supervisor importe seulement si l\'admin le lui a délégué', async () => {
    const refused = await request(app).post('/api/imports/excel').set('Authorization', asSupervisor);

    userModel.findById.mockImplementation(async (id) => ({ ...ACCOUNTS[id], can_import: true }));
    clearUserCache();
    // Permission accordée : la requête atteint la validation du fichier (aucun fichier → 400).
    const delegated = await request(app).post('/api/imports/excel').set('Authorization', asSupervisor);

    expect(refused.status).toBe(403);
    expect(delegated.status).toBe(400);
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
    expect(bookingModel.findAll).toHaveBeenCalledWith(expect.objectContaining({ status: 'retard', page: 1, limit: 10 }));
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

  // Numéro saisi par l'utilisateur ; date de fin et conteneurs prévus requis.
  const NEW_BOOKING = { booking_number: 'ZU1400003', shipping_company: 'MAERSK', client_id: 5, start_date: '2026-10-01', end_date: '2026-10-31', planned_quantity: 12 };

  it('création : 403 pour un opérateur', async () => {
    const res = await request(app).post('/api/bookings').set('Authorization', asOperator).send(NEW_BOOKING);

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Accès refusé : permissions insuffisantes.');
    expect(bookingModel.create).not.toHaveBeenCalled();
  });

  it('création : 201 pour un administrateur, avec le numéro saisi et son auteur', async () => {
    bookingModel.create.mockResolvedValue({ id: 10, ...NEW_BOOKING, status: 'en_cours' });

    const res = await request(app).post('/api/bookings').set('Authorization', asAdmin).send(NEW_BOOKING);

    expect(res.status).toBe(201);
    expect(bookingModel.create).toHaveBeenCalledWith(expect.objectContaining({ booking_number: 'ZU1400003', created_by: expect.any(Number) }), 'trx');
    expect(res.body.data).toMatchObject({ id: 10, booking_number: 'ZU1400003', status: 'en_cours' });
  });

  it('création : sans numéro, refusée (400) — jamais attribué automatiquement', async () => {
    const { booking_number: _omitted, ...withoutNumber } = NEW_BOOKING;
    const res = await request(app).post('/api/bookings').set('Authorization', asAdmin).send(withoutNumber);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Le numéro de booking est requis.');
    expect(bookingModel.create).not.toHaveBeenCalled();
  });

  it('création : sans date de fin ni conteneurs prévus, refusée (400)', async () => {
    const { end_date: _end, planned_quantity: _planned, ...incomplete } = NEW_BOOKING;
    const res = await request(app).post('/api/bookings').set('Authorization', asAdmin).send(incomplete);

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('La date de fin est requise.');
    expect(res.body.error).toContain('Le nombre de conteneurs prévus est requis.');
    expect(bookingModel.create).not.toHaveBeenCalled();
  });

  it('création : le statut ne peut pas être saisi (400)', async () => {
    const res = await request(app).post('/api/bookings').set('Authorization', asAdmin).send({ ...NEW_BOOKING, status: 'cloture' });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Le statut est calculé automatiquement');
    expect(bookingModel.create).not.toHaveBeenCalled();
  });

  it('création : relaie le 404 (client inconnu) du model, et une collision rare en 409 sans SQL', async () => {
    bookingModel.create.mockRejectedValueOnce(httpError(404, "Le client #5 n'existe pas."));
    const unknownClient = await request(app).post('/api/bookings').set('Authorization', asAdmin).send(NEW_BOOKING);

    // Course avec un import au même instant : l'index unique tranche.
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    bookingModel.create.mockRejectedValueOnce(pgError('23505', 'duplicate key value violates unique constraint "bookings_booking_number_unique"'));
    const collision = await request(app).post('/api/bookings').set('Authorization', asAdmin).send(NEW_BOOKING);
    console.warn.mockRestore();

    expect(unknownClient.status).toBe(404);
    expect(collision.status).toBe(409);
    expect(collision.body.error).toBe('Cette valeur existe déjà.');
  });

  describe('lecture d\'un document (pré-remplissage, aucune écriture)', () => {
    const XLSX = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(40)]);

    it('lit le document pour qui peut créer un booking, sans être pris pour un :id', async () => {
      extractBookingDocument.mockResolvedValue({ source: 'excel', fields: { booking_number: 'ZU1400003' }, missing: [], warnings: [] });

      const res = await request(app).post('/api/bookings/import-document').set('Authorization', asAdmin).attach('file', XLSX, 'booking.xlsx');

      expect(res.status).toBe(200);
      expect(res.body.data.fields).toEqual({ booking_number: 'ZU1400003' });
      expect(extractBookingDocument).toHaveBeenCalledWith(expect.objectContaining({ originalname: 'booking.xlsx' }));
      expect(bookingModel.create).not.toHaveBeenCalled();
    });

    it('403 pour un opérateur (il ne crée pas de booking)', async () => {
      const res = await request(app).post('/api/bookings/import-document').set('Authorization', asOperator).attach('file', XLSX, 'booking.xlsx');

      expect(res.status).toBe(403);
      expect(extractBookingDocument).not.toHaveBeenCalled();
    });

    it('relaie en français un PDF sans texte (scanné)', async () => {
      extractBookingDocument.mockRejectedValue(
        Object.assign(new Error('Ce PDF ne contient pas de texte lisible (document scanné ou photo) : saisissez les informations à la main.'), { status: 400 })
      );

      const res = await request(app)
        .post('/api/bookings/import-document')
        .set('Authorization', asSupervisor)
        .attach('file', Buffer.from('%PDF-1.4 scan'), { filename: 'scan.pdf', contentType: 'application/pdf' });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/document scanné/);
    });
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

  it('liste : 10 lignes par défaut et recherche nettoyée transmise au modèle', async () => {
    containerModel.findAll.mockResolvedValue({ data: [], pagination: {} });

    const res = await request(app).get('/api/containers?search=%20MSCU%20').set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(containerModel.findAll).toHaveBeenCalledWith({ search: 'MSCU', page: 1, limit: 10 });
  });

  it('modification : 400 pour un corps vide, sans appeler le modèle', async () => {
    const res = await request(app).put('/api/containers/5').set('Authorization', asAdmin).send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Aucune modification à enregistrer.');
    expect(containerModel.update).not.toHaveBeenCalled();
  });

  it('création : le numéro est normalisé (majuscules, sans espace ni tiret)', async () => {
    containerModel.create.mockResolvedValue({ id: 1 });

    const res = await request(app)
      .post('/api/containers')
      .set('Authorization', asAdmin)
      .send({ ...NEW_CONTAINER, container_number: 'test 000000-1' });

    expect(res.status).toBe(201);
    expect(containerModel.create).toHaveBeenCalledWith(expect.objectContaining({ container_number: 'TEST0000001' }), 'trx');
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
    expect(res.body.error).toContain('Le type doit être 40HC, 40FT, 20FT ou 10FT.');
    expect(res.body.error).toContain("L'état doit être PLEIN ou VIDE.");
    expect(containerModel.create).not.toHaveBeenCalled();
  });

  it('création : autorisée à l\'opérateur (saisie terrain), refusée au viewer', async () => {
    containerModel.create.mockResolvedValue({ id: 42, ...NEW_CONTAINER });

    const operator = await request(app).post('/api/containers').set('Authorization', asOperator).send(NEW_CONTAINER);
    const viewer = await request(app).post('/api/containers').set('Authorization', asViewer).send(NEW_CONTAINER);

    expect(operator.status).toBe(201);
    expect(viewer.status).toBe(403);
  });

  it('création : l\'auteur est enregistré, même si le client tente d\'en imposer un autre', async () => {
    containerModel.create.mockImplementation(async (data) => ({ id: 42, ...data }));

    await request(app).post('/api/containers').set('Authorization', asOperator).send({ ...NEW_CONTAINER, created_by: 1 });

    expect(containerModel.create).toHaveBeenCalledWith(expect.objectContaining({ created_by: 2 }), 'trx');
  });

  it('modification par l\'opérateur : ses conteneurs non traités seulement', async () => {
    containerModel.lockById.mockResolvedValueOnce({ id: 5, created_by: 2, is_processed: false });
    containerModel.update.mockResolvedValue({ id: 5, state: 'VIDE' });
    const own = await request(app).put('/api/containers/5').set('Authorization', asOperator).send({ state: 'VIDE' });

    containerModel.lockById.mockResolvedValueOnce({ id: 6, created_by: 3, is_processed: false });
    const other = await request(app).put('/api/containers/6').set('Authorization', asOperator).send({ state: 'VIDE' });

    expect(own.status).toBe(200);
    expect(other.status).toBe(403);
    expect(other.body.error).toBe('Vous ne pouvez modifier que les conteneurs que vous avez créés et qui ne sont pas encore traités.');
  });

  const EXIT = { vehicle_id: 7, destination_type: 'client', destination_name: 'CAMRAIL', reason: 'livraison', seal_number: 'P123', notes: 'RAS', processed: false };
  const EXIT_RESULT = { container: { id: 5, status: 'en_cours', movement_id: 31 }, document: { id: 4, document_number: 'BS-2026-000012' } };

  it('sortie : ouverte à l\'opérateur, avec son identifiant ; renvoie le conteneur et le bon (201)', async () => {
    containerExitService.exitContainer.mockResolvedValue(EXIT_RESULT);

    const res = await request(app).post('/api/containers/5/exit').set('Authorization', asOperator).send(EXIT);

    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ container: EXIT_RESULT.container, exit_document: EXIT_RESULT.document, driver_assignment: null });
    const [actor, id, body, trx] = containerExitService.exitContainer.mock.calls[0];
    expect([actor.id, id, trx]).toEqual([2, '5', 'trx']);
    expect(body).toEqual({ ...EXIT, assign_driver: false });
  });

  it('sortie : le véhicule, la destination, le motif et la réponse « traité » sont obligatoires (400 en français), sans rien écrire', async () => {
    const noVehicle = await request(app).post('/api/containers/5/exit').set('Authorization', asAdmin).send({ ...EXIT, vehicle_id: null });
    const noDestination = await request(app).post('/api/containers/5/exit').set('Authorization', asAdmin).send({ ...EXIT, destination_name: '' });
    const noReason = await request(app).post('/api/containers/5/exit').set('Authorization', asAdmin).send({ ...EXIT, reason: undefined });
    const noAnswer = await request(app).post('/api/containers/5/exit').set('Authorization', asAdmin).send({ ...EXIT, processed: undefined });
    const noVessel = await request(app).post('/api/containers/5/exit').set('Authorization', asAdmin).send({ ...EXIT, reason: 'export' });

    expect(noVehicle.body.error).toBe('Le véhicule est requis pour une sortie.');
    expect(noDestination.body.error).toBe('Le nom de la destination est requis.');
    expect(noReason.body.error).toBe('Le motif de sortie est requis.');
    expect(noAnswer.body.error).toBe('Indiquez si le conteneur est traité.');
    expect(noVessel.body.error).toBe('Le navire est requis pour un export.');
    expect([noVehicle, noDestination, noReason, noAnswer, noVessel].map((r) => r.status)).toEqual([400, 400, 400, 400, 400]);
    expect(containerExitService.exitContainer).not.toHaveBeenCalled();
  });

  it('sortie : les observations sont obligatoires (« RAS » suffit)', async () => {
    const noNotes = await request(app).post('/api/containers/5/exit').set('Authorization', asAdmin).send({ ...EXIT, notes: '  ' });
    expect(noNotes.status).toBe(400);
    expect(noNotes.body.error).toBe('Les observations sont requises.');
    expect(containerExitService.exitContainer).not.toHaveBeenCalled();
  });

  it("sortie : l'affectation durable du chauffeur exige le droit d'affecter (403 pour l'opérateur, sans rien écrire)", async () => {
    const res = await request(app)
      .post('/api/containers/5/exit')
      .set('Authorization', asOperator)
      .send({ ...EXIT, driver_id: 12, assign_driver: true });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("Vous n'avez pas le droit d'affecter un chauffeur à un véhicule.");
    expect(containerExitService.exitContainer).not.toHaveBeenCalled();
  });

  it('sortie : ignore la date, l\'auteur et le numéro fournis par le client (ni antidatage, ni usurpation)', async () => {
    containerExitService.exitContainer.mockResolvedValue(EXIT_RESULT);

    await request(app)
      .post('/api/containers/5/exit')
      .set('Authorization', asAdmin)
      .send({ ...EXIT, occurred_at: '2020-01-01T00:00:00Z', user_id: 99, issued_by: 99, document_number: 'BS-1999-000001' });

    const [actor, , body] = containerExitService.exitContainer.mock.calls[0];
    expect(actor.id).toBe(1);
    expect(body).toEqual({ ...EXIT, assign_driver: false });
  });

  it('sortie : 403 pour un viewer, 404 si inconnu, 409 si déjà sorti', async () => {
    const forbidden = await request(app).post('/api/containers/5/exit').set('Authorization', asViewer).send(EXIT);

    containerExitService.exitContainer.mockResolvedValueOnce(null);
    const missing = await request(app).post('/api/containers/999999/exit').set('Authorization', asAdmin).send(EXIT);

    containerExitService.exitContainer.mockRejectedValueOnce(httpError(409, 'Ce conteneur est déjà sorti : enregistrez son retour avant une nouvelle sortie.'));
    const already = await request(app).post('/api/containers/5/exit').set('Authorization', asAdmin).send(EXIT);

    expect([forbidden.status, missing.status, already.status]).toEqual([403, 404, 409]);
    expect(missing.body.error).toBe('Conteneur introuvable.');
    expect(containerExitService.exitContainer).toHaveBeenCalledTimes(2);
  });

  it('historique — rapport d\'un mouvement : ouvert au lecteur, identifiants contrôlés avant tout appel, 404 si inconnu', async () => {
    const historyService = require('../services/containerHistoryService');
    historyService.movementReport.mockResolvedValueOnce({ movement: { id: 3, kind: 'exit' } });

    const ok = await request(app).get('/api/containers/5/movements/3').set('Authorization', asViewer);
    expect(ok.status).toBe(200);
    expect(ok.body.data).toEqual({ movement: { id: 3, kind: 'exit' } });
    expect(historyService.movementReport).toHaveBeenCalledWith(5, 3);

    const bad = await request(app).get('/api/containers/5/movements/abc').set('Authorization', asViewer);
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe("L'identifiant du mouvement doit être un nombre.");
    expect(historyService.movementReport).toHaveBeenCalledTimes(1);

    historyService.movementReport.mockRejectedValueOnce(Object.assign(new Error('Mouvement introuvable.'), { status: 404 }));
    const missing = await request(app).get('/api/containers/5/movements/77').set('Authorization', asViewer);
    expect([missing.status, missing.body.error]).toEqual([404, 'Mouvement introuvable.']);

    const anonymous = await request(app).get('/api/containers/5/movements/3');
    expect(anonymous.status).toBe(401);
  });

  it('historique — PDF : ouvert au lecteur, en pièce jointe avec download=1, langue contrôlée', async () => {
    const historyService = require('../services/containerHistoryService');
    const { renderContainerHistory } = require('../services/containerHistoryPdfService');
    historyService.containerHistory.mockResolvedValue({ container: { id: 5, container_number: 'MSCU1234567' } });
    renderContainerHistory.mockResolvedValue(Buffer.from('%PDF-1.3 test'));

    const res = await request(app).get('/api/containers/5/history/pdf?download=1&lang=en').set('Authorization', asViewer);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe('attachment; filename="historique-MSCU1234567.pdf"');
    expect(renderContainerHistory.mock.calls[0][1].language).toBe('en');

    const badLang = await request(app).get('/api/containers/5/history/pdf?lang=de').set('Authorization', asViewer);
    expect(badLang.status).toBe(400);
  });

  it('retour sur le parc et « marquer traité » : ouverts à l\'opérateur, 404 si inconnu', async () => {
    containerExitService.returnContainer.mockResolvedValue({ id: 5, last_movement_type: 'IN' });
    containerExitService.markTreated.mockResolvedValue({ id: 5, status: 'traite' });

    const back = await request(app).post('/api/containers/5/return').set('Authorization', asOperator).send({});
    const treated = await request(app).post('/api/containers/5/mark-treated').set('Authorization', asOperator).send({});
    containerExitService.markTreated.mockResolvedValueOnce(null);
    const missing = await request(app).post('/api/containers/99/mark-treated').set('Authorization', asOperator).send({});
    const viewer = await request(app).post('/api/containers/5/return').set('Authorization', asViewer).send({});

    expect([back.status, treated.status, missing.status, viewer.status]).toEqual([200, 200, 404, 403]);
    expect(containerExitService.returnContainer.mock.calls[0][0].id).toBe(2);
  });

  it('l\'ancienne route « mark-processed » n\'existe plus', async () => {
    const res = await request(app).post('/api/containers/5/mark-processed').set('Authorization', asAdmin).send({ vehicle_id: 7 });
    expect(res.status).toBe(404);
  });

  it('« annuler le traitement » : supervisor avec motif ; motif obligatoire ; refusé à l\'opérateur', async () => {
    containerExitService.cancelLastExit.mockResolvedValue({ id: 5, is_processed: false, cancelled_movement_id: 31 });

    const ok = await request(app)
      .post('/api/containers/5/cancel-processing')
      .set('Authorization', asSupervisor)
      .send({ reason: 'Mauvais conteneur scanné' });
    const noReason = await request(app).post('/api/containers/5/cancel-processing').set('Authorization', asSupervisor).send({});
    const operator = await request(app)
      .post('/api/containers/5/cancel-processing')
      .set('Authorization', asOperator)
      .send({ reason: 'Mauvais conteneur scanné' });

    expect(ok.status).toBe(200);
    const [actor, id, options, trx] = containerExitService.cancelLastExit.mock.calls[0];
    expect([actor.id, id, trx]).toEqual([3, '5', 'trx']);
    expect(options).toEqual({ reason: 'Mauvais conteneur scanné', onlyTreated: true });
    expect(noReason.status).toBe(400);
    expect(noReason.body.error).toBe("Le motif de l'annulation est requis.");
    expect(operator.status).toBe(403);
  });

  it('« annuler la sortie » : motif obligatoire, réservé aux responsables, annule aussi le bon', async () => {
    containerExitService.cancelLastExit.mockResolvedValue({ id: 5, cancelled_movement_id: 31, cancelled_document_number: 'BS-2026-000012' });

    const ok = await request(app).post('/api/containers/5/cancel-exit').set('Authorization', asSupervisor).send({ reason: 'Sortie saisie par erreur' });
    const noReason = await request(app).post('/api/containers/5/cancel-exit').set('Authorization', asSupervisor).send({});
    const operator = await request(app).post('/api/containers/5/cancel-exit').set('Authorization', asOperator).send({ reason: 'Sortie saisie par erreur' });

    expect([ok.status, noReason.status, operator.status]).toEqual([200, 400, 403]);
    expect(containerExitService.cancelLastExit.mock.calls[0][2]).toEqual({ reason: 'Sortie saisie par erreur', onlyTreated: false });
  });

  it('« annuler le traitement » : 404 si inconnu, 409 si non traité', async () => {
    containerExitService.cancelLastExit.mockResolvedValueOnce(null);
    const missing = await request(app).post('/api/containers/99/cancel-processing').set('Authorization', asAdmin).send({ reason: 'Erreur de saisie' });

    containerExitService.cancelLastExit.mockRejectedValueOnce(httpError(409, "Ce conteneur n'est pas marqué comme traité."));
    const notProcessed = await request(app).post('/api/containers/5/cancel-processing').set('Authorization', asAdmin).send({ reason: 'Erreur de saisie' });

    expect([missing.status, notProcessed.status]).toEqual([404, 409]);
    expect(missing.body.error).toBe('Conteneur introuvable.');
  });

  it('bons de sortie d\'un conteneur : lisibles par tous, 404 si le conteneur est inconnu', async () => {
    containerModel.listExitDocuments.mockResolvedValueOnce([{ id: 4, document_number: 'BS-2026-000012' }]);
    const viewer = await request(app).get('/api/containers/5/exit-documents').set('Authorization', asViewer);
    containerModel.listExitDocuments.mockResolvedValueOnce(null);
    const missing = await request(app).get('/api/containers/99/exit-documents').set('Authorization', asViewer);

    expect(viewer.status).toBe(200);
    expect(viewer.body.data).toEqual([{ id: 4, document_number: 'BS-2026-000012' }]);
    expect(missing.status).toBe(404);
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

  it('mouvements : 400 pour un identifiant négatif', async () => {
    const res = await request(app).get('/api/containers/-1/movements').set('Authorization', asOperator);

    expect(res.status).toBe(400);
    expect(containerModel.getMovements).not.toHaveBeenCalled();
  });
});

describe('Clients', () => {
  const CLIENT = { id: 7, code: 'CLI0007', name: 'PULLMAN', type: 'imp_exp' };
  const PAGE = { data: [CLIENT], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } };

  it('401 sans token', async () => {
    const res = await request(app).get('/api/clients');

    expect(res.status).toBe(401);
    expect(clientModel.findPaginated).not.toHaveBeenCalled();
  });

  describe('GET /api/clients', () => {
    it.each([
      ['viewer', asViewer],
      ['operator', asOperator],
      ['supervisor', asSupervisor],
      ['admin', asAdmin],
    ])('%s : liste paginée (200)', async (role, token) => {
      clientModel.findPaginated.mockResolvedValue(PAGE);

      const res = await request(app).get('/api/clients').set('Authorization', token);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true, data: { clients: [CLIENT], pagination: PAGE.pagination }, error: null });
    });

    it('applique les valeurs par défaut de pagination', async () => {
      clientModel.findPaginated.mockResolvedValue(PAGE);

      await request(app).get('/api/clients').set('Authorization', asViewer);

      expect(clientModel.findPaginated).toHaveBeenCalledWith({ page: 1, limit: 10 });
    });

    it('transmet les filtres convertis (nombres, recherche nettoyée)', async () => {
      clientModel.findPaginated.mockResolvedValue(PAGE);

      await request(app)
        .get('/api/clients?page=2&limit=10&type=intermediaire&search=%20PULLMAN%20&inconnu=1')
        .set('Authorization', asViewer);

      expect(clientModel.findPaginated).toHaveBeenCalledWith({ page: 2, limit: 10, type: 'intermediaire', search: 'PULLMAN' });
    });

    it.each([
      ['type inconnu', 'type=fournisseur', 'La catégorie doit être Intermédiaire, IMP/EXP, Hinterland ou Particulier.'],
      ['limit au-delà de 100', 'limit=500', null],
      ['page nulle', 'page=0', null],
    ])('400 : %s', async (label, query, message) => {
      const res = await request(app).get(`/api/clients?${query}`).set('Authorization', asViewer);

      expect(res.status).toBe(400);
      if (message) expect(res.body.error).toContain(message);
      expect(clientModel.findPaginated).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/clients/:id', () => {
    it('renvoie le client et son nombre de bookings', async () => {
      clientModel.findDetail.mockResolvedValue({ ...CLIENT, bookings_count: 2 });

      const res = await request(app).get('/api/clients/7').set('Authorization', asViewer);

      expect(res.status).toBe(200);
      expect(clientModel.findDetail).toHaveBeenCalledWith('7');
      expect(res.body.data.bookings_count).toBe(2);
    });

    it('404 en français', async () => {
      clientModel.findDetail.mockResolvedValue(null);

      const res = await request(app).get('/api/clients/999').set('Authorization', asViewer);

      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Client introuvable.');
    });

    it('400 sur un identifiant non numérique', async () => {
      const res = await request(app).get('/api/clients/abc').set('Authorization', asViewer);

      expect(res.status).toBe(400);
      expect(clientModel.findDetail).not.toHaveBeenCalled();
    });

    it('400 sur un identifiant au-delà des entiers PostgreSQL (évite une 500)', async () => {
      const res = await request(app).get('/api/clients/99999999999').set('Authorization', asViewer);

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("L'identifiant est trop grand.");
      expect(clientModel.findDetail).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/clients', () => {
    it.each([
      ['viewer', asViewer],
      ['operator', asOperator],
    ])('%s : 403', async (role, token) => {
      const res = await request(app).post('/api/clients').set('Authorization', token).send({ name: 'PULLMAN' });

      expect(res.status).toBe(403);
      expect(clientModel.create).not.toHaveBeenCalled();
    });

    it.each([
      ['supervisor', asSupervisor],
      ['admin', asAdmin],
    ])('%s : 201, sans code (généré par le modèle) et catégorie IMP/EXP par défaut', async (role, token) => {
      clientModel.create.mockResolvedValue(CLIENT);

      const res = await request(app).post('/api/clients').set('Authorization', token).send({ name: '  PULLMAN ' });

      expect(res.status).toBe(201);
      expect(clientModel.create).toHaveBeenCalledWith({ name: 'PULLMAN', type: 'imp_exp' }, 'trx');
      expect(res.body.data).toEqual(CLIENT);
    });

    it('ignore les champs inconnus (id, created_at…)', async () => {
      clientModel.create.mockResolvedValue(CLIENT);

      await request(app).post('/api/clients').set('Authorization', asAdmin).send({ name: 'PULLMAN', id: 99, created_at: 'x' });

      expect(clientModel.create).toHaveBeenCalledWith({ name: 'PULLMAN', type: 'imp_exp' }, 'trx');
    });

    it('400 avec tous les messages en français', async () => {
      const res = await request(app)
        .post('/api/clients')
        .set('Authorization', asAdmin)
        .send({ type: 'partenaire', email: 'pas-un-email', phone: '1'.repeat(31) });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Le nom du client est requis.');
      expect(res.body.error).toContain('La catégorie doit être Intermédiaire, IMP/EXP, Hinterland ou Particulier.');
      expect(res.body.error).toContain("L'adresse e-mail n'est pas valide.");
      expect(res.body.error).toContain('Le numéro de téléphone ne doit pas dépasser 30 caractères.');
      expect(clientModel.create).not.toHaveBeenCalled();
    });

    it('409 : nom déjà utilisé (message métier)', async () => {
      clientModel.create.mockRejectedValue(httpError(409, 'Le nom de client "PULLMAN" est déjà utilisé.'));

      const res = await request(app).post('/api/clients').set('Authorization', asAdmin).send({ name: 'PULLMAN' });

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Le nom de client "PULLMAN" est déjà utilisé.');
    });

    it('409 : code dupliqué par concurrence (contrainte UNIQUE), sans SQL brut', async () => {
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      clientModel.create.mockRejectedValue(
        pgError('23505', 'duplicate key value violates unique constraint "clients_code_unique"')
      );

      const res = await request(app).post('/api/clients').set('Authorization', asAdmin).send({ name: 'PULLMAN' });

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Cette valeur existe déjà.');
      expect(JSON.stringify(res.body)).not.toMatch(/duplicate|constraint|clients_code/);
      console.warn.mockRestore();
    });

    it('500 générique sur une erreur inattendue', async () => {
      clientModel.create.mockRejectedValue(new Error('connexion perdue à 10.0.0.1'));

      const res = await request(app).post('/api/clients').set('Authorization', asAdmin).send({ name: 'PULLMAN' });

      expect(res.status).toBe(500);
      expect(res.body.error).toBe('Erreur interne du serveur.');
    });
  });

  describe('PUT /api/clients/:id', () => {
    it.each([
      ['viewer', asViewer],
      ['operator', asOperator],
    ])('%s : 403', async (role, token) => {
      const res = await request(app).put('/api/clients/7').set('Authorization', token).send({ city: 'Douala' });

      expect(res.status).toBe(403);
      expect(clientModel.update).not.toHaveBeenCalled();
    });

    it('supervisor : 200, sans imposer de type par défaut', async () => {
      clientModel.update.mockResolvedValue({ ...CLIENT, city: 'Douala' });

      const res = await request(app).put('/api/clients/7').set('Authorization', asSupervisor).send({ city: 'Douala' });

      expect(res.status).toBe(200);
      expect(clientModel.update).toHaveBeenCalledWith('7', { city: 'Douala' }, 'trx');
    });

    it('400 : corps vide', async () => {
      const res = await request(app).put('/api/clients/7').set('Authorization', asAdmin).send({});

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Aucune modification fournie.');
    });

    it('400 : code vidé', async () => {
      const res = await request(app).put('/api/clients/7').set('Authorization', asAdmin).send({ code: '' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Le code client ne peut pas être vide.');
    });

    it('400 : second numéro identique au premier', async () => {
      const res = await request(app)
        .put('/api/clients/7')
        .set('Authorization', asAdmin)
        .send({ phone: '699001122', phone_2: '699001122' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Le second numéro doit être différent du premier.');
    });

    it('404 : client introuvable', async () => {
      clientModel.update.mockResolvedValue(undefined);

      const res = await request(app).put('/api/clients/999').set('Authorization', asAdmin).send({ city: 'Douala' });

      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Client introuvable.');
    });

    it('409 : code déjà utilisé par un autre client', async () => {
      clientModel.update.mockRejectedValue(httpError(409, 'Le code client "CLI0004" est déjà utilisé.'));

      const res = await request(app).put('/api/clients/7').set('Authorization', asAdmin).send({ code: 'CLI0004' });

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Le code client "CLI0004" est déjà utilisé.');
    });
  });

  describe('DELETE /api/clients/:id', () => {
    it.each([
      ['viewer', asViewer],
      ['operator', asOperator],
      ['supervisor', asSupervisor],
    ])('%s : 403', async (role, token) => {
      const res = await request(app).delete('/api/clients/7').set('Authorization', token);

      expect(res.status).toBe(403);
      expect(clientModel.remove).not.toHaveBeenCalled();
    });

    it('admin : 204', async () => {
      clientModel.remove.mockResolvedValue(CLIENT);

      const res = await request(app).delete('/api/clients/7').set('Authorization', asAdmin);

      expect(res.status).toBe(204);
      expect(clientModel.remove).toHaveBeenCalledWith('7', 'trx');
    });

    it('404 : client introuvable', async () => {
      clientModel.remove.mockResolvedValue(null);

      const res = await request(app).delete('/api/clients/999').set('Authorization', asAdmin);

      expect(res.status).toBe(404);
    });

    it('409 : bookings associés', async () => {
      clientModel.remove.mockRejectedValue(
        httpError(409, 'Impossible de supprimer le client "PULLMAN" : 3 booking(s) associé(s).')
      );

      const res = await request(app).delete('/api/clients/7').set('Authorization', asAdmin);

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Impossible de supprimer le client "PULLMAN" : 3 booking(s) associé(s).');
    });
  });
});

// Ressources de la Phase 3 : leur model n'est pas simulé ; db lève une erreur si
// la requête passe le contrôle de permission, ce qui donne un 500 (et non un 403).
describe('Permissions sur les autres ressources', () => {

  it.each([
    ['operator', 'POST', '/api/clients', asOperator],
    ['operator', 'PUT', '/api/vehicles/1', asOperator],
    ['operator', 'POST', '/api/sales', asOperator],
    ['operator', 'GET', '/api/cash-transactions', asOperator],
    ['operator', 'GET', '/api/expenses', asOperator],
    ['operator', 'DELETE', '/api/chat-embeddings/1', asOperator],
    ['supervisor', 'DELETE', '/api/clients/1', asSupervisor],
    ['supervisor', 'POST', '/api/chart-of-accounts', asSupervisor],
    ['supervisor', 'POST', '/api/imports/excel', asSupervisor],
  ])('%s : %s %s → 403', async (role, method, url, token) => {
    const res = await request(app)[method.toLowerCase()](url).set('Authorization', token).send({});

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Accès refusé : permissions insuffisantes.');
  });

  it.each(['PUT', 'PATCH', 'DELETE'])('caisse : %s n\'existe pas, même pour l\'admin (ajout seul)', async (method) => {
    const res = await request(app)[method.toLowerCase()]('/api/cash-transactions/1').set('Authorization', asAdmin).send({});

    expect(res.status).toBe(404);
    expect(res.body.error).toBe(`Route introuvable : ${method} /api/cash-transactions/1`);
  });

  it.each([
    ['operator', 'POST', '/api/containers', asOperator],
    ['operator', 'GET', '/api/clients', asOperator],
    ['supervisor', 'POST', '/api/cash-transactions', asSupervisor],
    ['supervisor', 'GET', '/api/expenses', asSupervisor],
    ['admin', 'DELETE', '/api/clients/1', asAdmin],
  ])('%s : %s %s passe le contrôle de permission', async (role, method, url, token) => {
    const res = await request(app)[method.toLowerCase()](url).set('Authorization', token).send({});

    expect([401, 403]).not.toContain(res.status);
  });

  it.each(['GET /api/fuel', 'GET /api/fuel/1', 'POST /api/fuel', 'GET /api/fuel/anomalies'])("module carburant retiré : %s n'existe plus", async (route) => {
    const [method, url] = route.split(' ');
    const res = await request(app)[method.toLowerCase()](url).set('Authorization', asAdmin).send({});

    expect(res.status).toBe(404);
    expect(res.body.error).toBe(`Route introuvable : ${route}`);
  });

  it('401 sans token sur une ressource de la Phase 3', async () => {
    const res = await request(app).post('/api/cash-transactions').send({});

    expect(res.status).toBe(401);
  });
});

describe('Indicateurs des listes (GET /stats)', () => {
  const cases = [
    ['bookings', () => bookingModel.getListStats, { total: 3, by_status: { en_cours: 1, retard: 1, cloture: 1 }, remaining_containers: 4, late_containers: 2 }],
    ['containers', () => containerModel.getListStats, { total: 5, by_state: { PLEIN: 3, VIDE: 2 }, pending: 1 }],
    ['clients', () => clientModel.getListStats, { total: 2, by_type: { intermediaire: 1, imp_exp: 1, hinterland: 0, particulier: 0 } }],
  ];

  it.each(cases)('/api/%s/stats : lisible par le lecteur, sans être pris pour un identifiant', async (resource, model, stats) => {
    model().mockResolvedValue(stats);

    const res = await request(app).get(`/api/${resource}/stats`).set('Authorization', asViewer);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: stats, error: null });
    expect(model()).toHaveBeenCalledTimes(1);
  });

  it.each(cases)('/api/%s/stats : 401 sans authentification', async (resource, model) => {
    const res = await request(app).get(`/api/${resource}/stats`);

    expect(res.status).toBe(401);
    expect(model()).not.toHaveBeenCalled();
  });

  it.each(cases)('/api/%s/stats : erreur base → 500 sans détail technique', async (resource, model) => {
    model().mockRejectedValue(new Error('connexion perdue'));

    const res = await request(app).get(`/api/${resource}/stats`).set('Authorization', asViewer);

    expect(res.status).toBe(500);
    expect(res.body.error).not.toMatch(/connexion perdue/);
  });
});

describe('Routes inconnues', () => {
  it('404 en français', async () => {
    const res = await request(app).get('/api/inexistant');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, data: null, error: 'Route introuvable : GET /api/inexistant' });
  });
});
