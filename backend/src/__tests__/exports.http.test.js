// « Mes téléchargements », de bout en bout : routes → authentification → validation Joi →
// contrôleur → service (simulé). Les règles (droits du module, plafonds, nom) sont testées dans
// exportService.test.js ; ici : le câblage, la validation, les en-têtes du fichier et les erreurs.
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () => {
  const db = jest.fn(() => {
    throw new Error('Accès base inattendu');
  });
  db.transaction = jest.fn((callback) => callback('trx'));
  return db;
});
jest.mock('../services/auditService', () => ({
  record: jest.fn(async (req, spec, work) => work('trx')),
  logSafely: jest.fn(async () => {}),
  log: jest.fn(async () => {}),
}));
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({ findById: jest.fn(), findByEmail: jest.fn() }));
jest.mock('../services/exportService', () => ({
  create: jest.fn(),
  list: jest.fn(),
  download: jest.fn(),
  refresh: jest.fn(),
  rename: jest.fn(),
  remove: jest.fn(),
}));

const request = require('supertest');
const app = require('../app');
const userModel = require('../models/userModel');
const service = require('../services/exportService');
const { generateToken } = require('../services/authService');
const { clearUserCache } = require('../services/currentUserService');

const ACCOUNTS = { 1: { role: 'admin' }, 3: { role: 'operator', language: 'en' }, 5: { role: 'viewer', is_active: false } };
const token = (id) => `Bearer ${generateToken({ id, email: 'x@example.com', role: 'admin' })}`;
const EXPORT = { id: 11, module: 'bookings', format: 'pdf', name: 'Bookings - 24/10/2026 11:02', available: true };

let server;
beforeAll(() => {
  server = app.listen(0);
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  jest.clearAllMocks();
  clearUserCache();
  userModel.findById.mockImplementation(async (id) =>
    ACCOUNTS[id]
      ? { id, email: `compte${id}@example.com`, is_active: true, can_import: false, must_change_password: false, language: 'fr', ...ACCOUNTS[id] }
      : null
  );
  service.create.mockResolvedValue(EXPORT);
  service.list.mockResolvedValue({ exports: [EXPORT], pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } });
  service.refresh.mockResolvedValue(EXPORT);
  service.rename.mockResolvedValue({ ...EXPORT, name: 'Retards' });
  service.remove.mockResolvedValue(EXPORT);
});

describe('POST /api/exports', () => {
  it('creates an export of a module with the filters of its screen (201)', async () => {
    const res = await request(server)
      .post('/api/exports')
      .set('Authorization', token(1))
      .send({ module: 'bookings', format: 'pdf', filters: { status: 'retard' } });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ success: true, data: EXPORT, error: null });
    const [req, body] = service.create.mock.calls[0];
    expect(req.user).toMatchObject({ id: 1, role: 'admin' });
    expect(body).toEqual({ module: 'bookings', format: 'pdf', filters: { status: 'retard' } });
  });

  it('rejects an unknown module or format with a French 400, and translates it for an English account', async () => {
    const res = await request(server).post('/api/exports').set('Authorization', token(1)).send({ module: 'cash', format: 'pdf' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Module inconnu : export impossible.');

    const en = await request(server).post('/api/exports').set('Authorization', token(3)).send({ module: 'bookings', format: 'docx' });
    expect(en.body.error).toBe('The format must be PDF or Excel.');
    expect(service.create).not.toHaveBeenCalled();
  });

  it('relays a business refusal of the service (403 module, 409 quota) in the language of the account', async () => {
    service.create.mockRejectedValue(Object.assign(new Error('Vous conservez déjà 50 téléchargements : supprimez-en un pour en créer un nouveau.'), { status: 409 }));
    const res = await request(server).post('/api/exports').set('Authorization', token(3)).send({ module: 'bookings', format: 'xlsx' });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('You already keep 50 downloads: delete one to create a new one.');
  });

  it('requires a token and an active account', async () => {
    expect((await request(server).post('/api/exports').send({ module: 'bookings', format: 'pdf' })).status).toBe(401);
    expect((await request(server).get('/api/exports').set('Authorization', token(5))).status).toBe(401);
  });
});

describe('GET /api/exports and the file', () => {
  it('lists the exports of the account, paginated and optionally by module', async () => {
    const res = await request(server).get('/api/exports?module=containers&page=2&limit=20').set('Authorization', token(1));
    expect(res.status).toBe(200);
    expect(service.list).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), { module: 'containers', page: 2, limit: 20 });
  });

  it('cleans the list filters: format, search (trimmed, empty ignored), expiring, sort', async () => {
    await request(server).get('/api/exports?format=xlsx&search=%20mois%20&expiring=true&sort=name').set('Authorization', token(1));
    expect(service.list).toHaveBeenLastCalledWith(expect.objectContaining({ id: 1 }), { format: 'xlsx', search: 'mois', expiring: true, sort: 'name', page: 1, limit: 10 });

    await request(server).get('/api/exports?search=').set('Authorization', token(1));
    expect(service.list).toHaveBeenLastCalledWith(expect.objectContaining({ id: 1 }), { page: 1, limit: 10 });
  });

  it('refuses an unknown format or sort (400) before reading anything', async () => {
    service.list.mockClear();
    const format = await request(server).get('/api/exports?format=docx').set('Authorization', token(1));
    const sort = await request(server).get('/api/exports?sort=size;drop').set('Authorization', token(1));

    expect(format.status).toBe(400);
    expect(format.body.error).toBe('Le format doit être PDF ou Excel.');
    expect(sort.status).toBe(400);
    expect(sort.body.error).toBe('Tri inconnu.');
    expect(service.list).not.toHaveBeenCalled();
  });

  it('sends the file as an attachment, never cached, with its exact name', async () => {
    service.download.mockResolvedValue({ fileName: 'Véhicules - 24-10-2026 11-02.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', content: Buffer.from('PK') });
    const res = await request(server).get('/api/exports/11/file').set('Authorization', token(1));
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="Vehicules - 24-10-2026 11-02.xlsx"; filename*=UTF-8''${encodeURIComponent('Véhicules - 24-10-2026 11-02.xlsx')}`
    );
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('404 for an export that is not the account’s, unknown or expired; 400 for a bad id', async () => {
    service.download.mockResolvedValue(null);
    const res = await request(server).get('/api/exports/99/file').set('Authorization', token(1));
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Téléchargement introuvable ou expiré.');
    expect((await request(server).get('/api/exports/abc/file').set('Authorization', token(1))).status).toBe(400);
  });
});

describe('refresh, rename, delete', () => {
  it('refreshes, renames (trimmed) and deletes an export of the account', async () => {
    expect((await request(server).post('/api/exports/11/refresh').set('Authorization', token(1))).status).toBe(200);
    expect(service.refresh).toHaveBeenCalledWith(expect.objectContaining({ user: expect.objectContaining({ id: 1 }) }), 11);

    const renamed = await request(server).patch('/api/exports/11').set('Authorization', token(1)).send({ name: '  Retards  ' });
    expect(renamed.status).toBe(200);
    expect(service.rename).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), 11, 'Retards');

    const deleted = await request(server).delete('/api/exports/11').set('Authorization', token(1));
    expect(deleted.body.data).toEqual({ id: 11 });
  });

  it('refuses an empty or too long name', async () => {
    expect((await request(server).patch('/api/exports/11').set('Authorization', token(1)).send({ name: '   ' })).body.error).toBe('Le nom ne peut pas être vide.');
    expect((await request(server).patch('/api/exports/11').set('Authorization', token(1)).send({ name: 'x'.repeat(121) })).body.error).toBe(
      'Le nom ne doit pas dépasser 120 caractères.'
    );
    expect(service.rename).not.toHaveBeenCalled();
  });

  it('404 when the export to refresh, rename or delete is not found', async () => {
    service.refresh.mockResolvedValue(null);
    service.rename.mockResolvedValue(null);
    service.remove.mockResolvedValue(null);
    expect((await request(server).post('/api/exports/9/refresh').set('Authorization', token(1))).status).toBe(404);
    expect((await request(server).patch('/api/exports/9').set('Authorization', token(1)).send({ name: 'A' })).status).toBe(404);
    expect((await request(server).delete('/api/exports/9').set('Authorization', token(1))).status).toBe(404);
  });
});
