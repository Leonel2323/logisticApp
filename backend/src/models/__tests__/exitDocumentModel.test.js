// Bons de sortie : SQL réellement compilé par Knex (aucune base).
jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const model = require('../exitDocumentModel');
const { SHARE_MAX_ACTIVE } = require('../../constants/exits');

afterEach(() => db.fake.reset());

const find = (pattern) => db.fake.find(pattern);

describe('allocateNumber', () => {
  it('increments the yearly counter in a single statement and formats the number', async () => {
    db.fake.when(/exit_document_counters/, [{ last_number: 7 }]);

    const number = await db.transaction((trx) => model.allocateNumber(trx, 2026));

    expect(number).toBe('BS-2026-000007');
    const [statement] = find(/exit_document_counters/);
    expect(statement.sql).toMatch(/ON CONFLICT \(year\) DO UPDATE SET last_number = exit_document_counters\.last_number \+ 1/);
    expect(statement.sql).toMatch(/RETURNING last_number/);
    expect(statement.bindings).toEqual([2026]);
  });

  it('pads to six digits', () => {
    expect(model.formatNumber(2026, 1)).toBe('BS-2026-000001');
    expect(model.formatNumber(2027, 123456)).toBe('BS-2027-123456');
  });
});

describe('insert / reads', () => {
  it('returns the document without exposing the verification code', async () => {
    db.fake.when(/^insert into "exit_documents"/, [{ id: 1, document_number: 'BS-2026-000001' }]);

    const doc = await db.transaction((trx) => model.insert(trx, { document_number: 'BS-2026-000001' }));

    expect(doc.id).toBe(1);
    expect(find(/^insert into "exit_documents"/)[0].sql).not.toMatch(/returning .*"verification_code"/);
  });

  it('lists the documents of a container, newest first, without the code', async () => {
    db.fake.when(/from "exit_documents"/, [{ id: 2 }, { id: 1 }]);

    await model.listByContainer(5);

    const [query] = find(/from "exit_documents"/);
    expect(query.sql).toMatch(/where "container_id" = \$1 order by "issued_at" desc, "id" desc/);
    expect(query.sql).not.toMatch(/verification_code/);
  });

  it('reads the code only through the explicit WithCode / ByNumber reads', async () => {
    db.fake.when(/from "exit_documents"/, [{ id: 1 }]);
    await model.findById(1);
    await model.findByIdWithCode(1);
    await model.findByNumber('BS-2026-000001');
    const [plain, withCode, byNumber] = find(/from "exit_documents"/);
    expect(plain.sql).not.toMatch(/verification_code/);
    expect(withCode.sql).toMatch(/"verification_code"/);
    expect(byNumber.sql).toMatch(/"verification_code"/);
  });
});

describe('cancelByMovement', () => {
  it('marks only the active document of the movement as cancelled, with who and why', async () => {
    db.fake.when(/^update "exit_documents"/, [{ id: 1, document_number: 'BS-2026-000001' }]);

    const result = await db.transaction((trx) => model.cancelByMovement(trx, 31, { userId: 2, reason: 'Erreur' }));

    const [update] = find(/^update "exit_documents"/);
    expect(update.sql).toMatch(/where "movement_id" = \$\d+ and "cancelled_at" is null/);
    expect(update.bindings).toEqual(expect.arrayContaining([2, 'Erreur', 31]));
    expect(result).toEqual({ id: 1, document_number: 'BS-2026-000001' });
  });

  it('does nothing for an exit without document (imported history)', async () => {
    db.fake.when(/^update "exit_documents"/, []);
    await expect(db.transaction((trx) => model.cancelByMovement(trx, 31, { userId: 2, reason: 'x' }))).resolves.toBeNull();
  });
});

describe('suggestDestinations', () => {
  it('suggests past destinations, most used first, escaping the search term', async () => {
    db.fake.when(/from "exit_documents"/, [{ destination_name: 'CAMRAIL Bonabéri' }]);

    await expect(model.suggestDestinations('50%_a')).resolves.toEqual(['CAMRAIL Bonabéri']);

    const [query] = find(/from "exit_documents"/);
    expect(query.sql).toMatch(/group by "destination_name" order by "uses" desc, "destination_name" asc limit/);
    expect(query.sql).toMatch(/destination_name ILIKE \$1 ESCAPE/);
    expect(query.bindings[0]).toBe(String.raw`%50\%\_a%`);
  });

  it('works without a term', async () => {
    db.fake.when(/from "exit_documents"/, []);
    await model.suggestDestinations('  ');
    expect(find(/from "exit_documents"/)[0].sql).not.toMatch(/ILIKE/);
  });
});

describe('share links', () => {
  const HASH = 'a'.repeat(64);
  const create = () =>
    db.transaction((trx) => model.insertLink(trx, { documentId: 1, tokenHash: HASH, language: 'fr', expiresAt: '2026-10-23T10:00:00Z', userId: 2 }));

  it('creates a link after locking the document, storing only the fingerprint', async () => {
    db.fake.when(/for update/, [{ id: 1 }]);
    db.fake.when(/count\(\*\)/, [{ count: 2 }]);
    db.fake.when(/^insert into "exit_document_links"/, [{ id: 9, document_id: 1 }]);

    const link = await create();

    expect(link.id).toBe(9);
    const sql = db.fake.sql();
    expect(sql.findIndex((s) => /for update/.test(s))).toBeLessThan(sql.findIndex((s) => /^insert into "exit_document_links"/.test(s)));
    const [insert] = find(/^insert into "exit_document_links"/);
    expect(insert.bindings).toContain(HASH);
    expect(insert.sql).not.toMatch(/"token"/);
  });

  it('refuses a link beyond the active limit', async () => {
    db.fake.when(/for update/, [{ id: 1 }]);
    db.fake.when(/count\(\*\)/, [{ count: SHARE_MAX_ACTIVE }]);

    await expect(create()).rejects.toMatchObject({ status: 409 });
    expect(find(/^insert into "exit_document_links"/)).toHaveLength(0);
  });

  it('counts only links that are neither revoked nor expired', async () => {
    db.fake.when(/count\(\*\)/, [{ count: 3 }]);
    await expect(model.countActiveLinks(1)).resolves.toBe(3);
    expect(find(/count\(\*\)/)[0].sql).toMatch(/"revoked_at" is null and "expires_at" > CURRENT_TIMESTAMP/);
  });

  it('revokes a link of this document only, once', async () => {
    db.fake.when(/for update/, [{ id: 9, revoked_at: null }]);
    db.fake.when(/^update "exit_document_links"/, [{ id: 9, revoked_at: 'now' }]);

    const link = await db.transaction((trx) => model.revokeLink(trx, { documentId: 1, linkId: 9, userId: 2 }));

    expect(link.revoked_at).toBe('now');
    expect(find(/for update/)[0].bindings).toEqual(expect.arrayContaining([9, 1]));
  });

  it('leaves an already revoked link untouched', async () => {
    db.fake.when(/for update/, [{ id: 9, revoked_at: '2026-10-01' }]);
    const again = await db.transaction((trx) => model.revokeLink(trx, { documentId: 1, linkId: 9, userId: 2 }));
    expect(again.revoked_at).toBe('2026-10-01');
    expect(find(/^update "exit_document_links"/)).toHaveLength(0);
  });

  it('ignores a link of another document', async () => {
    db.fake.when(/for update/, []);
    await expect(db.transaction((trx) => model.revokeLink(trx, { documentId: 2, linkId: 9, userId: 2 }))).resolves.toBeNull();
  });

  it('finds an active link by the fingerprint of its token, with its document', async () => {
    db.fake.when(/from "exit_document_links"/, [{ id: 9, document_id: 1 }]);
    db.fake.when(/from "exit_documents"/, [{ id: 1, verification_code: 'ABCDEFGH2345' }]);

    const found = await model.findActiveLinkByHash('b'.repeat(64));

    expect(found.link.id).toBe(9);
    expect(found.document.id).toBe(1);
    expect(find(/from "exit_document_links"/)[0].sql).toMatch(/"token_hash" = \$1 and "revoked_at" is null and "expires_at" > CURRENT_TIMESTAMP/);
  });

  it('returns null for an unknown, revoked or expired link', async () => {
    db.fake.when(/from "exit_document_links"/, []);
    await expect(model.findActiveLinkByHash('c'.repeat(64))).resolves.toBeNull();
  });

  it('records an access', async () => {
    await model.recordLinkAccess(9);
    const [update] = find(/^update "exit_document_links"/);
    expect(update.sql).toMatch(/"access_count" = access_count \+ 1/);
    expect(update.sql).toMatch(/"last_accessed_at" = CURRENT_TIMESTAMP/);
  });
});
