// Bons de sortie, de bout en bout (HTTP) : routes connectées (droits, PDF, liens de partage) et routes
// publiques (sans compte : jeton, vérification, débit limité).
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () => jest.fn(() => {
  throw new Error('Accès base inattendu');
}));
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({ findById: jest.fn(), findByEmail: jest.fn() }));
jest.mock('../models/exitDocumentModel');
jest.mock('../services/auditService', () => ({ record: jest.fn(), logSafely: jest.fn(), log: jest.fn() }));

const auditEntries = [];
// record exécute l'action avec une transaction factice « trx » et retient l'entrée (détails comme le journal les écrirait).
const recordImpl = async (req, spec, work) => {
  const result = await work('trx');
  if (result) auditEntries.push({ spec, details: spec.details?.(result) });
  return result;
};

const audit = require('../services/auditService');
const request = require('supertest');
const app = require('../app');
const userModel = require('../models/userModel');
const exitDocuments = require('../models/exitDocumentModel');
const { generateToken } = require('../services/authService');
const { clearUserCache } = require('../services/currentUserService');
const { generateToken: newToken, hashToken } = require('../utils/shareToken');

const account = (id, role) => ({ id, email: `compte${id}@example.com`, full_name: `Compte ${id}`, role, is_active: true, can_import: false, must_change_password: false, language: 'fr' });
const ACCOUNTS = { 1: account(1, 'admin'), 3: account(3, 'operator'), 4: account(4, 'viewer') };
const bearer = (id) => `Bearer ${generateToken({ id, email: 'x@example.com', role: 'admin' })}`;

const DOCUMENT = {
  id: 4,
  movement_id: 31,
  container_id: 5,
  document_number: 'BS-2026-000012',
  verification_code: 'ABCDEFGH2345',
  destination_type: 'client',
  destination_name: 'CAMRAIL',
  destination_address: null,
  reason: 'livraison',
  reason_note: null,
  vessel_name: null,
  voyage_number: null,
  seal_number: null,
  notes: null,
  processed: false,
  language: 'fr',
  issued_by: 1,
  issued_at: '2026-10-20T09:30:00.000Z',
  cancelled_at: null,
  cancel_reason: null,
  snapshot: {
    container: { number: 'MSCU1234567', type: '40FT', state: 'PLEIN' },
    driver: { name: 'Paul Ngono', phone: '+237655000222' },
    issuer: { name: 'Compte 1' },
  },
};
const { verification_code: _code, ...WITHOUT_CODE } = DOCUMENT;

let server;
beforeAll(() => {
  server = app.listen(0);
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  jest.resetAllMocks();
  auditEntries.length = 0;
  audit.record.mockImplementation(recordImpl);
  audit.logSafely.mockResolvedValue(undefined);
  clearUserCache();
  userModel.findById.mockImplementation(async (id) => ACCOUNTS[id]);
});

describe('GET /api/exit-documents/:id', () => {
  it('is readable by any account that can read containers, and needs a token', async () => {
    exitDocuments.findById.mockResolvedValue(WITHOUT_CODE);

    const viewer = await request(server).get('/api/exit-documents/4').set('Authorization', bearer(4));
    const anonymous = await request(server).get('/api/exit-documents/4');

    expect(viewer.status).toBe(200);
    expect(viewer.body.data.document_number).toBe('BS-2026-000012');
    expect(JSON.stringify(viewer.body)).not.toContain('ABCDEFGH2345');
    expect(anonymous.status).toBe(401);
  });

  it('answers 404 for an unknown document and 400 for an invalid identifier', async () => {
    exitDocuments.findById.mockResolvedValue(undefined);
    const missing = await request(server).get('/api/exit-documents/99').set('Authorization', bearer(1));
    const invalid = await request(server).get('/api/exit-documents/abc').set('Authorization', bearer(1));
    expect([missing.status, invalid.status]).toEqual([404, 400]);
    expect(missing.body.error).toBe('Bon de sortie introuvable.');
  });
});

describe('GET /api/exit-documents/:id/pdf', () => {
  const get = (query = '', id = 1) =>
    request(server)
      .get(`/api/exit-documents/4/pdf${query}`)
      .set('Authorization', bearer(id))
      .buffer(true)
      .parse((res, done) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });

  it('sends a PDF inline, never cached, in the language of the account by default', async () => {
    exitDocuments.findByIdWithCode.mockResolvedValue(DOCUMENT);

    const res = await get();

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe('inline; filename="bon-de-sortie-BS-2026-000012.pdf"');
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.body.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('forces the download with ?download=1', async () => {
    exitDocuments.findByIdWithCode.mockResolvedValue(DOCUMENT);
    const res = await get('?download=1&lang=en');
    expect(res.headers['content-disposition']).toBe('attachment; filename="bon-de-sortie-BS-2026-000012.pdf"');
  });

  it('answers a JSON error, not a PDF, for an unknown document or a bad parameter', async () => {
    exitDocuments.findByIdWithCode.mockResolvedValue(undefined);
    const missing = await request(server).get('/api/exit-documents/4/pdf').set('Authorization', bearer(1));
    const badLang = await request(server).get('/api/exit-documents/4/pdf?lang=de').set('Authorization', bearer(1));

    expect(missing.status).toBe(404);
    expect(missing.body.error).toBe('Bon de sortie introuvable.');
    expect(badLang.status).toBe(400);
    expect(badLang.body.error).toBe('La langue doit être fr ou en.');
  });
});

describe('destination suggestions', () => {
  it('suggests destinations already used, before the /:id routes', async () => {
    exitDocuments.suggestDestinations.mockResolvedValue(['CAMRAIL Bonabéri']);

    const res = await request(server).get('/api/exit-documents/destinations?q=cam').set('Authorization', bearer(4));

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(['CAMRAIL Bonabéri']);
    expect(exitDocuments.suggestDestinations).toHaveBeenCalledWith('cam');
  });
});

describe('share links (connected)', () => {
  beforeEach(() => {
    exitDocuments.findById.mockResolvedValue(WITHOUT_CODE);
    exitDocuments.insertLink.mockImplementation(async (_trx, row) => ({ id: 9, document_id: row.documentId, language: row.language, expires_at: row.expiresAt, created_by: row.userId }));
  });

  it('creates a link for an operator, shows the token once, and keeps it out of the audit log', async () => {
    const res = await request(server).post('/api/exit-documents/4/links').set('Authorization', bearer(3)).send({ expires_in_hours: 24 });

    expect(res.status).toBe(201);
    const { token, url, link } = res.body.data;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url).toMatch(new RegExp(`/bon/${token}$`));
    expect(link.state).toBe('active');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(exitDocuments.insertLink.mock.calls[0][1].tokenHash).toBe(hashToken(token));
    expect(auditEntries).toHaveLength(1);
    expect(auditEntries[0].spec.action).toBe('exit_document.share');
    expect(JSON.stringify(auditEntries[0])).not.toContain(token);
  });

  it('refuses a viewer, a bad duration, and a cancelled document', async () => {
    const viewer = await request(server).post('/api/exit-documents/4/links').set('Authorization', bearer(4)).send({});
    const tooLong = await request(server).post('/api/exit-documents/4/links').set('Authorization', bearer(1)).send({ expires_in_hours: 9999 });
    exitDocuments.findById.mockResolvedValue({ ...WITHOUT_CODE, cancelled_at: '2026-10-21T00:00:00Z' });
    const cancelled = await request(server).post('/api/exit-documents/4/links').set('Authorization', bearer(1)).send({});

    expect([viewer.status, tooLong.status, cancelled.status]).toEqual([403, 400, 409]);
    expect(tooLong.body.error).toBe('La durée de validité ne doit pas dépasser 720 heures.');
    expect(cancelled.body.error).toBe('Ce bon est annulé : il ne peut plus être partagé.');
  });

  it('lists the links with their state, without any token or fingerprint', async () => {
    exitDocuments.listLinks.mockResolvedValue([{ id: 9, document_id: 4, expires_at: '2999-01-01T00:00:00Z', revoked_at: null }]);

    const res = await request(server).get('/api/exit-documents/4/links').set('Authorization', bearer(3));

    expect(res.status).toBe(200);
    expect(res.body.data[0].state).toBe('active');
    expect(JSON.stringify(res.body)).not.toMatch(/token/);
  });

  it('revokes a link of the document and answers 404 for another document link', async () => {
    exitDocuments.revokeLink.mockResolvedValueOnce({ id: 9, revoked_at: 'now' });
    const ok = await request(server).delete('/api/exit-documents/4/links/9').set('Authorization', bearer(3));
    exitDocuments.revokeLink.mockResolvedValueOnce(null);
    const other = await request(server).delete('/api/exit-documents/4/links/77').set('Authorization', bearer(3));
    const viewer = await request(server).delete('/api/exit-documents/4/links/9').set('Authorization', bearer(4));

    expect([ok.status, other.status, viewer.status]).toEqual([200, 404, 403]);
    expect(ok.body.data.state).toBe('revoked');
    expect(other.body.error).toBe('Lien de partage introuvable.');
    expect(auditEntries.map((e) => e.spec.action)).toEqual(['exit_document.revoke_link']);
  });
});

describe('public routes (no account)', () => {
  const TOKEN = newToken();
  const FOUND = { link: { id: 9, language: 'fr', expires_at: '2999-01-01T00:00:00Z' }, document: DOCUMENT };

  it('shows the document to whoever holds a valid link, without a token or a code in the answer', async () => {
    exitDocuments.findActiveLinkByHash.mockResolvedValue(FOUND);

    const res = await request(server).get(`/api/public/exit-documents/${TOKEN}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ document_number: 'BS-2026-000012', status: 'valid', language: 'fr' });
    expect(res.body.data.sections.container).toContainEqual(['Numéro', 'MSCU1234567']);
    expect(JSON.stringify(res.body)).not.toContain('ABCDEFGH2345');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(exitDocuments.findActiveLinkByHash).toHaveBeenCalledWith(hashToken(TOKEN));
    expect(exitDocuments.recordLinkAccess).toHaveBeenCalledWith(9);
  });

  it('answers the same 404 for an unknown, expired or revoked link, and 400 for a malformed one without a query', async () => {
    exitDocuments.findActiveLinkByHash.mockResolvedValue(null);

    const unknown = await request(server).get(`/api/public/exit-documents/${newToken()}`);
    const malformed = await request(server).get('/api/public/exit-documents/court');

    expect(unknown.status).toBe(404);
    expect(unknown.body.error).toBe('Ce lien est invalide, expiré ou a été révoqué.');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error).toBe('Lien invalide.');
    expect(exitDocuments.findActiveLinkByHash).toHaveBeenCalledTimes(1);
  });

  it('sends the PDF through the link, in the language of the link', async () => {
    exitDocuments.findActiveLinkByHash.mockResolvedValue({ ...FOUND, link: { ...FOUND.link, language: 'en' } });

    const res = await request(server)
      .get(`/api/public/exit-documents/${TOKEN}/pdf?download=1`)
      .buffer(true)
      .parse((r, done) => {
        const chunks = [];
        r.on('data', (chunk) => chunks.push(chunk));
        r.on('end', () => done(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="bon-de-sortie-BS-2026-000012\.pdf"$/);
    expect(res.body.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('keeps showing a cancelled document as cancelled through its link', async () => {
    exitDocuments.findActiveLinkByHash.mockResolvedValue({ ...FOUND, document: { ...DOCUMENT, cancelled_at: '2026-10-21T08:00:00Z', cancel_reason: 'Erreur' } });
    const res = await request(server).get(`/api/public/exit-documents/${TOKEN}`);
    expect(res.body.data).toMatchObject({ status: 'cancelled', cancel_reason: 'Erreur' });
  });

  it('verifies a slip from its QR: valid, cancelled, or not found (same answer for a wrong code)', async () => {
    exitDocuments.findByNumber.mockResolvedValueOnce(DOCUMENT);
    const valid = await request(server).get('/api/public/exit-documents/verify/BS-2026-000012/ABCDEFGH2345');
    exitDocuments.findByNumber.mockResolvedValueOnce({ ...DOCUMENT, cancelled_at: '2026-10-21T08:00:00Z' });
    const cancelled = await request(server).get('/api/public/exit-documents/verify/BS-2026-000012/ABCDEFGH2345');
    exitDocuments.findByNumber.mockResolvedValueOnce(DOCUMENT);
    const wrongCode = await request(server).get('/api/public/exit-documents/verify/BS-2026-000012/ZZZZZZZZZZZZ');
    exitDocuments.findByNumber.mockResolvedValueOnce(undefined);
    const unknown = await request(server).get('/api/public/exit-documents/verify/BS-2026-999999/ABCDEFGH2345');
    const malformed = await request(server).get('/api/public/exit-documents/verify/BS-26-1/abc');

    expect(valid.body.data).toEqual({
      document_number: 'BS-2026-000012',
      status: 'valid',
      issued_at: '2026-10-20T09:30:00.000Z',
      cancelled_at: null,
      container_number: 'MSCU1234567',
      destination_name: 'CAMRAIL',
    });
    expect(cancelled.body.data.status).toBe('cancelled');
    expect([wrongCode.status, unknown.status]).toEqual([404, 404]);
    expect(wrongCode.body.error).toBe(unknown.body.error);
    expect(malformed.status).toBe(400);
  });

  it('limits the rate per address: a guessing attempt ends in 429', async () => {
    exitDocuments.findByNumber.mockResolvedValue(undefined);
    const statuses = [];
    for (let i = 0; i < 25; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      const res = await request(server)
        .get('/api/public/exit-documents/verify/BS-2026-000001/ABCDEFGH2345')
        .set('X-Forwarded-For', '203.0.113.9');
      statuses.push(res.status);
    }
    expect(statuses.filter((s) => s === 404).length).toBeGreaterThan(0);
    expect(statuses).toContain(429);
    expect(statuses.at(-1)).toBe(429);
  });
});
