// Historique des fichiers d'import : bout en bout HTTP (authentification, permission, validation,
// envoi multipart, téléchargement), service simulé.
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () => jest.fn(() => {
  throw new Error('Accès base inattendu dans un test HTTP');
}));
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({ findByEmail: jest.fn(), findById: jest.fn(), create: jest.fn() }));
jest.mock('../services/importFileService', () => ({
  upload: jest.fn(),
  commit: jest.fn(),
  list: jest.fn(),
  stats: jest.fn(),
  get: jest.fn(),
  download: jest.fn(),
  recipients: jest.fn(),
  share: jest.fn(),
  unshare: jest.fn(),
  remove: jest.fn(),
}));

const request = require('supertest');
const app = require('../app');
const { generateToken } = require('../services/authService');
const userModel = require('../models/userModel');
const service = require('../services/importFileService');
const { clearUserCache } = require('../services/currentUserService');

const account = (id, role, extra = {}) => ({ id, email: `${role}${id}@example.com`, full_name: 'Test', role, is_active: true, can_import: false, must_change_password: false, ...extra });
const ACCOUNTS = { 1: account(1, 'admin'), 2: account(2, 'supervisor'), 3: account(3, 'supervisor', { can_import: true }), 4: account(4, 'operator') };
const as = (id) => `Bearer ${generateToken({ id, email: ACCOUNTS[id].email, role: ACCOUNTS[id].role })}`;

const XLSX = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('contenu')]);
const PDF = Buffer.from('%PDF-1.7 contenu');

beforeEach(() => {
  jest.clearAllMocks();
  clearUserCache();
  userModel.findById.mockImplementation(async (id) => ACCOUNTS[id]);
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => console.error.mockRestore());

describe('accès', () => {
  it('opens the page to the admin and the supervisor with delegated import, not to the others', async () => {
    service.list.mockResolvedValue({ files: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } });

    const statuses = [];
    for (const id of [1, 3, 2, 4]) {
      // eslint-disable-next-line no-await-in-loop
      statuses.push((await request(app).get('/api/imports/files').set('Authorization', as(id))).status);
    }

    expect(statuses).toEqual([200, 200, 403, 403]);
    expect(service.list).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), { page: 1, limit: 10 });
  });
});

describe('POST /api/imports/files', () => {
  it('receives an Excel or a PDF file and answers its record (201)', async () => {
    service.upload.mockImplementation(async (user, file) => ({ id: 9, file_name: file.originalname, status: 'analysed' }));

    const excel = await request(app).post('/api/imports/files').set('Authorization', as(3)).attach('file', XLSX, 'suivi.xlsx');
    const pdf = await request(app).post('/api/imports/files').set('Authorization', as(3)).attach('file', PDF, { filename: 'booking.pdf', contentType: 'application/pdf' });

    expect([excel.status, pdf.status]).toEqual([201, 201]);
    expect(pdf.body.data).toEqual({ id: 9, file_name: 'booking.pdf', status: 'analysed' });
    expect(service.upload.mock.calls[1][1].buffer.equals(PDF)).toBe(true);
  });

  it('refuses another type, or a PDF renamed into .xlsx, before the service', async () => {
    const csv = await request(app).post('/api/imports/files').set('Authorization', as(1)).attach('file', Buffer.from('a;b'), { filename: 'export.csv', contentType: 'text/csv' });
    const renamed = await request(app).post('/api/imports/files').set('Authorization', as(1)).attach('file', PDF, 'faux.xlsx');

    expect([csv.status, csv.body.error]).toEqual([400, 'Seuls les fichiers Excel (.xlsx) et PDF sont acceptés.']);
    expect([renamed.status, renamed.body.error]).toEqual([400, 'Le contenu du fichier ne correspond pas à un classeur .xlsx ou à un PDF valide.']);
    expect(service.upload).not.toHaveBeenCalled();
  });
});

describe('GET /api/imports/files/:id/download', () => {
  it('sends the file as uploaded, with its exact name', async () => {
    service.download.mockResolvedValue({ file_name: 'Réservation n°1.pdf', mime_type: 'application/pdf', content: PDF });

    const res = await request(app).get('/api/imports/files/9/download').set('Authorization', as(3)).buffer(true).parse((stream, done) => {
      const chunks = [];
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('end', () => done(null, Buffer.concat(chunks)));
    });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe(`attachment; filename="Reservation n_1.pdf"; filename*=UTF-8''R%C3%A9servation%20n%C2%B01.pdf`);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.body.equals(PDF)).toBe(true);
  });

  it('answers 404 for a file that does not exist or is not visible, and 400 for an invalid id', async () => {
    service.download.mockResolvedValue(null);

    const missing = await request(app).get('/api/imports/files/99/download').set('Authorization', as(3));
    const invalid = await request(app).get('/api/imports/files/abc/download').set('Authorization', as(3));

    expect([missing.status, missing.body.error]).toEqual([404, 'Fichier introuvable.']);
    expect([invalid.status, invalid.body.error]).toEqual([400, 'Identifiant de fichier invalide.']);
  });
});

describe('partage et suppression', () => {
  it('validates the accounts to share with', async () => {
    const empty = await request(app).post('/api/imports/files/9/shares').set('Authorization', as(3)).send({ user_ids: [] });
    const twice = await request(app).post('/api/imports/files/9/shares').set('Authorization', as(3)).send({ user_ids: [5, 5] });

    expect([empty.status, empty.body.error]).toEqual([400, 'Choisissez au moins un compte.']);
    expect([twice.status, twice.body.error]).toEqual([400, 'Un compte est choisi deux fois.']);
    expect(service.share).not.toHaveBeenCalled();
  });

  it('passes the accounts, then the refusals of the service through', async () => {
    service.share.mockResolvedValueOnce({ id: 9, shares: [{ user_id: 5 }] }).mockRejectedValueOnce(Object.assign(new Error('Seul l’auteur du fichier ou un administrateur peut le partager.'), { status: 403 }));

    const ok = await request(app).post('/api/imports/files/9/shares').set('Authorization', as(3)).send({ user_ids: ['5'] });
    const refused = await request(app).post('/api/imports/files/9/shares').set('Authorization', as(3)).send({ user_ids: [5] });

    expect(ok.status).toBe(200);
    expect(service.share).toHaveBeenNthCalledWith(1, expect.anything(), 9, [5]);
    expect([refused.status, refused.body.error]).toEqual([403, 'Seul l’auteur du fichier ou un administrateur peut le partager.']);
  });

  it('deletes a file (204) and removes a share (204), 404 when gone', async () => {
    service.remove.mockResolvedValueOnce({ id: 9 }).mockResolvedValueOnce(null);
    service.unshare.mockResolvedValue({ removed: true });

    expect((await request(app).delete('/api/imports/files/9').set('Authorization', as(1))).status).toBe(204);
    expect((await request(app).delete('/api/imports/files/9').set('Authorization', as(1))).status).toBe(404);
    expect((await request(app).delete('/api/imports/files/9/shares/5').set('Authorization', as(3))).status).toBe(204);
    expect(service.unshare).toHaveBeenCalledWith(expect.anything(), 9, 5);
  });
});

describe('import depuis la copie conservée', () => {
  it('imports the stored file and answers its new state, or the business refusal', async () => {
    service.commit
      .mockResolvedValueOnce({ id: 9, status: 'imported' })
      .mockRejectedValueOnce(Object.assign(new Error('Informations manquantes dans le PDF : Date de fin.'), { status: 422 }));

    const ok = await request(app).post('/api/imports/files/9/import').set('Authorization', as(3));
    const missing = await request(app).post('/api/imports/files/9/import').set('Authorization', as(3));

    expect([ok.status, ok.body.data.status]).toEqual([200, 'imported']);
    expect([missing.status, missing.body.error]).toEqual([422, 'Informations manquantes dans le PDF : Date de fin.']);
  });

  it('lists the recipients and the counters', async () => {
    service.recipients.mockResolvedValue([{ id: 1, full_name: 'Alice' }]);
    service.stats.mockResolvedValue({ total: 2, imported: 1, analysed: 1, failed: 0, shared_with_me: 0 });

    const recipients = await request(app).get('/api/imports/recipients?search=ali').set('Authorization', as(3));
    const stats = await request(app).get('/api/imports/files/stats').set('Authorization', as(3));

    expect(recipients.body.data).toEqual([{ id: 1, full_name: 'Alice' }]);
    expect(service.recipients).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }), { search: 'ali' });
    expect(stats.body.data.total).toBe(2);
  });
});
