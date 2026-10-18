// Historique des fichiers : SQL réel (PostgreSQL) compilé par une base simulée.
jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const importFileModel = require('../importFileModel');

const SUP = { userId: 3, isAdmin: false };
const ADMIN = { userId: 1, isAdmin: true };

beforeEach(() => db.fake.reset());

describe('visibilité', () => {
  it('shows a non-admin their own files and those shared with them, never the content in a list', async () => {
    db.fake.when(/count\(\*\)/, [{ count: '1' }]).when(/^select "f"\."id"/, [{ id: 9, file_name: 'a.xlsx' }]);

    const page = await importFileModel.list(SUP, { page: 1, limit: 10 });

    const [count, rows] = db.fake.sql();
    for (const sql of [count, rows]) {
      expect(sql).toContain('("f"."uploaded_by" = $1 or exists (select 1 from "import_file_shares" as "s" where s.file_id = f.id and "s"."user_id" = $2))');
    }
    expect(rows).not.toContain('"f"."content"');
    expect(rows).toContain('order by "f"."created_at" desc, "f"."id" desc');
    expect(page).toEqual({ data: [{ id: 9, file_name: 'a.xlsx', shares: [] }], pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } });
  });

  it('shows every file to an admin (supervision), filtered by status and name', async () => {
    db.fake.when(/count\(\*\)/, [{ count: '0' }]);

    await importFileModel.list(ADMIN, { status: 'failed', search: 'suivi_%', page: 2, limit: 10 });

    const [count] = db.fake.sql();
    expect(count).not.toContain('"f"."uploaded_by" =');
    expect(count).not.toContain('join');
    expect(count).toContain('"f"."status" = $1');
    expect(count).toContain('"f"."file_name" ilike $2');
    expect(db.fake.queries[0].bindings.slice(0, 2)).toEqual(['failed', '%suivi\\_\\%%']);
  });

  it('narrows to « mine » or « shared with me » on request', async () => {
    db.fake.when(/count\(\*\)/, [{ count: '0' }]);

    await importFileModel.list({ ...ADMIN, scope: 'mine' });
    await importFileModel.list({ ...SUP, scope: 'shared' });

    const counts = db.fake.find(/count\(\*\)/).map((query) => query.sql);
    expect(counts[0]).toContain('where "f"."uploaded_by" = $1');
    expect(counts[1]).toContain('where exists (select 1 from "import_file_shares" as "s"');
    expect(counts[1]).not.toContain('"f"."uploaded_by" =');
  });

  it('reads the content of a single visible file only when asked (download, import)', async () => {
    db.fake.when(/from "import_files" as "f"/, [{ id: 9 }]);

    await importFileModel.findVisible(9, SUP);
    await importFileModel.findVisible(9, SUP, { withContent: true });

    const [meta, withContent] = db.fake.sql();
    expect(meta).not.toContain('"f"."content"');
    expect(withContent).toContain('"f"."content"');
    expect(withContent).toContain('"f"."id" = $3');
  });
});

describe('écritures', () => {
  it('marks a file imported only once (a concurrent second call finds nothing)', async () => {
    db.fake.when(/^update "import_files"/, [], { once: true });

    await expect(importFileModel.markImported(9, { userId: 3, result: { booking: { id: 1 } } })).resolves.toBeNull();
    const update = db.fake.find(/^update "import_files"/)[0];
    expect(update.sql).toContain('where "id" = $');
    expect(update.sql).toContain('"status" = $');
    expect(update.bindings).toContain('analysed');
  });

  it('ignores a share that already exists', async () => {
    db.fake.when(/^insert into "import_file_shares"/, [{ user_id: 5 }]);

    await expect(importFileModel.addShares(9, [5, 1], 3)).resolves.toEqual([5]);
    expect(db.fake.sql()[0]).toContain('on conflict ("file_id", "user_id") do nothing');
  });
});

describe('destinataires', () => {
  it('offers active admins and supervisors with delegated import, never the author', async () => {
    db.fake.when(/from "users"/, [{ id: 1, full_name: 'Alice' }]);

    await importFileModel.recipients(3, { search: 'ali' });

    const [sql] = db.fake.sql();
    expect(sql).toContain('"is_active" = $1');
    expect(sql).toContain('not "id" = $2');
    expect(sql).toContain('("role" = $3 or ("role" = $4 and "can_import" = $5))');
    expect(db.fake.queries[0].bindings).toEqual(expect.arrayContaining([true, 3, 'admin', 'supervisor', '%ali%', 50]));
  });
});
