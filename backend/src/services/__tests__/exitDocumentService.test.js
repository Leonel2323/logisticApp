jest.mock('../../config/db', () => jest.fn());
jest.mock('../../models/exitDocumentModel');

const exitDocuments = require('../../models/exitDocumentModel');
const service = require('../exitDocumentService');
const { generateToken, hashToken } = require('../../utils/shareToken');

const ACTOR = { id: 2 };
const NOW = new Date('2026-10-20T10:00:00.000Z');
const DOCUMENT = {
  id: 1,
  document_number: 'BS-2026-000012',
  verification_code: 'ABCDEFGH2345',
  destination_type: 'client',
  destination_name: 'CAMRAIL',
  reason: 'livraison',
  processed: false,
  language: 'fr',
  issued_at: '2026-10-20T09:30:00.000Z',
  cancelled_at: null,
  snapshot: { container: { number: 'MSCU1234567', type: '40FT', state: 'PLEIN' }, driver: { name: 'Paul Ngono', phone: '+237655000222' } },
};

beforeEach(() => {
  jest.resetAllMocks();
  exitDocuments.findById.mockResolvedValue(DOCUMENT);
  exitDocuments.insertLink.mockImplementation(async (_trx, row) => ({ id: 9, document_id: row.documentId, language: row.language, expires_at: row.expiresAt }));
});

describe('createShareLink', () => {
  it('returns the token once, stores only its fingerprint, and expires after 72 hours by default', async () => {
    const result = await service.createShareLink(ACTOR, 1, {}, 'trx', { now: NOW });

    const [, row] = exitDocuments.insertLink.mock.calls[0];
    expect(row.tokenHash).toBe(hashToken(result.token));
    expect(row).not.toHaveProperty('token');
    expect(row.expiresAt).toEqual(new Date('2026-10-23T10:00:00.000Z'));
    expect(row).toMatchObject({ documentId: 1, userId: 2, language: 'fr' });
    expect(result.url).toMatch(new RegExp(`^https?://[^/]+/bon/${result.token}$`));
    expect(result.link.state).toBe('active');
    expect(result.link).not.toHaveProperty('token_hash');
  });

  it('honours the duration and the language of the recipient', async () => {
    await service.createShareLink(ACTOR, 1, { expires_in_hours: 24, language: 'en' }, 'trx', { now: NOW });

    const [, row] = exitDocuments.insertLink.mock.calls[0];
    expect(row.expiresAt).toEqual(new Date('2026-10-21T10:00:00.000Z'));
    expect(row.language).toBe('en');
  });

  it('falls back on the language of the document when the requested one is unknown', async () => {
    exitDocuments.findById.mockResolvedValue({ ...DOCUMENT, language: 'en' });
    await service.createShareLink(ACTOR, 1, { language: 'xx' }, 'trx', { now: NOW });
    expect(exitDocuments.insertLink.mock.calls[0][1].language).toBe('en');
  });

  it('never gives the same token twice', async () => {
    const a = await service.createShareLink(ACTOR, 1, {}, 'trx');
    const b = await service.createShareLink(ACTOR, 1, {}, 'trx');
    expect(a.token).not.toBe(b.token);
  });

  it('returns null for an unknown document', async () => {
    exitDocuments.findById.mockResolvedValue(null);
    await expect(service.createShareLink(ACTOR, 9, {}, 'trx')).resolves.toBeNull();
    expect(exitDocuments.insertLink).not.toHaveBeenCalled();
  });

  it('refuses (409) to share a cancelled document', async () => {
    exitDocuments.findById.mockResolvedValue({ ...DOCUMENT, cancelled_at: '2026-10-21' });

    await expect(service.createShareLink(ACTOR, 1, {}, 'trx')).rejects.toMatchObject({
      status: 409,
      message: 'Ce bon est annulé : il ne peut plus être partagé.',
    });
    expect(exitDocuments.insertLink).not.toHaveBeenCalled();
  });
});

describe('listShareLinks', () => {
  it('derives the state from the dates', async () => {
    exitDocuments.listLinks.mockResolvedValue([
      { id: 3, expires_at: '2026-10-25T00:00:00Z', revoked_at: null },
      { id: 2, expires_at: '2026-10-19T00:00:00Z', revoked_at: null },
      { id: 1, expires_at: '2026-10-25T00:00:00Z', revoked_at: '2026-10-19T00:00:00Z' },
    ]);

    const links = await service.listShareLinks(1, { now: NOW });

    expect(links.map((l) => l.state)).toEqual(['active', 'expired', 'revoked']);
  });

  it('is null for an unknown document', async () => {
    exitDocuments.findById.mockResolvedValue(null);
    await expect(service.listShareLinks(9)).resolves.toBeNull();
  });
});

describe('revokeShareLink', () => {
  it('revokes through the model, scoped to the document', async () => {
    exitDocuments.revokeLink.mockResolvedValue({ id: 9, revoked_at: 'now' });
    await expect(service.revokeShareLink(ACTOR, 1, 9, 'trx')).resolves.toMatchObject({ id: 9, state: 'revoked', document_id: 1 });
    expect(exitDocuments.revokeLink).toHaveBeenCalledWith('trx', { documentId: 1, linkId: 9, userId: 2 });
  });

  it('is null when the link does not belong to the document', async () => {
    exitDocuments.revokeLink.mockResolvedValue(null);
    await expect(service.revokeShareLink(ACTOR, 1, 9, 'trx')).resolves.toBeNull();
  });
});

describe('openSharedDocument', () => {
  it('looks the link up by fingerprint and records the access', async () => {
    const token = generateToken();
    exitDocuments.findActiveLinkByHash.mockResolvedValue({ link: { id: 9 }, document: DOCUMENT });
    exitDocuments.recordLinkAccess.mockResolvedValue(1);

    const found = await service.openSharedDocument(token);

    expect(exitDocuments.findActiveLinkByHash).toHaveBeenCalledWith(hashToken(token));
    expect(exitDocuments.recordLinkAccess).toHaveBeenCalledWith(9);
    expect(found.document.id).toBe(1);
  });

  it('does not even query the database for a malformed token', async () => {
    await expect(service.openSharedDocument('court')).resolves.toBeNull();
    await expect(service.openSharedDocument(undefined)).resolves.toBeNull();
    expect(exitDocuments.findActiveLinkByHash).not.toHaveBeenCalled();
  });

  it('answers null for an unknown, expired or revoked link, the same way', async () => {
    exitDocuments.findActiveLinkByHash.mockResolvedValue(null);
    await expect(service.openSharedDocument(generateToken())).resolves.toBeNull();
    expect(exitDocuments.recordLinkAccess).not.toHaveBeenCalled();
  });

  it('still answers when the access cannot be recorded', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    exitDocuments.findActiveLinkByHash.mockResolvedValue({ link: { id: 9 }, document: DOCUMENT });
    exitDocuments.recordLinkAccess.mockRejectedValue(new Error('panne'));

    await expect(service.openSharedDocument(generateToken())).resolves.toMatchObject({ link: { id: 9 } });
    spy.mockRestore();
  });
});

describe('publicSummary', () => {
  it('shows the same lines as the PDF, the status and the end of the link, never the code', () => {
    const summary = service.publicSummary({ document: DOCUMENT, link: { language: 'fr', expires_at: '2026-10-23T10:00:00Z' } });

    expect(summary).toMatchObject({ document_number: 'BS-2026-000012', status: 'valid', expires_at: '2026-10-23T10:00:00Z', language: 'fr' });
    expect(summary.sections.container).toContainEqual(['Numéro', 'MSCU1234567']);
    expect(summary.sections.transport).toContainEqual(['Téléphone', '+237655000222']);
    expect(JSON.stringify(summary)).not.toContain('ABCDEFGH2345');
  });

  it('marks a cancelled document with its reason', () => {
    const summary = service.publicSummary({ document: { ...DOCUMENT, cancelled_at: '2026-10-21T08:00:00Z', cancel_reason: 'Erreur' }, link: {} });
    expect(summary).toMatchObject({ status: 'cancelled', cancel_reason: 'Erreur' });
  });

  it('follows the language of the link, or the one requested', () => {
    expect(service.publicSummary({ document: DOCUMENT, link: { language: 'en' } }).sections.container[0][0]).toBe('Number');
    expect(service.publicSummary({ document: DOCUMENT, link: { language: 'en' } }, 'fr').sections.container[0][0]).toBe('Numéro');
  });
});

describe('verifyDocument', () => {
  it('confirms a document with the right number and code, and reveals only the essentials', async () => {
    exitDocuments.findByNumber.mockResolvedValue(DOCUMENT);

    const result = await service.verifyDocument('BS-2026-000012', 'ABCDEFGH2345');

    expect(result).toEqual({
      document_number: 'BS-2026-000012',
      status: 'valid',
      issued_at: '2026-10-20T09:30:00.000Z',
      cancelled_at: null,
      container_number: 'MSCU1234567',
      destination_name: 'CAMRAIL',
    });
  });

  it('reports a cancelled document as cancelled', async () => {
    exitDocuments.findByNumber.mockResolvedValue({ ...DOCUMENT, cancelled_at: '2026-10-21T08:00:00Z' });
    await expect(service.verifyDocument('BS-2026-000012', 'ABCDEFGH2345')).resolves.toMatchObject({ status: 'cancelled' });
  });

  it('answers the same for a wrong code and an unknown number', async () => {
    exitDocuments.findByNumber.mockResolvedValueOnce(DOCUMENT);
    await expect(service.verifyDocument('BS-2026-000012', 'ZZZZZZZZZZZZ')).resolves.toBeNull();
    exitDocuments.findByNumber.mockResolvedValueOnce(null);
    await expect(service.verifyDocument('BS-2026-999999', 'ABCDEFGH2345')).resolves.toBeNull();
  });
});
