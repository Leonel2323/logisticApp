// Exports « Mes téléchargements » : le SQL vérifié est celui qui partirait en base (faux client Knex).
jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const model = require('../exportModel');

afterEach(() => {
  db.fake.reset();
});

const lastQuery = () => db.fake.queries.at(-1);
const OWN = /"user_id" = \$\d+ and "expires_at" > CURRENT_TIMESTAMP/;

describe('reads are limited to the account and to files still kept', () => {
  it('findOwn lists without the file content, most recent first, paginated', async () => {
    db.fake.when(/count\(\*\)/, [{ count: '12' }]);
    db.fake.when(/select "id"/, [{ id: 3, name: 'Conteneurs - 24/10/2026 11:02' }]);

    const result = await model.findOwn(7, { module: 'containers', page: 2, limit: 10 });

    expect(result.pagination).toEqual({ page: 2, limit: 10, total: 12, totalPages: 2 });
    const list = db.fake.find(/select "id"/)[0];
    expect(list.sql).not.toMatch(/"content"/);
    expect(list.sql).toMatch(OWN);
    expect(list.sql).toMatch(/"module" = \$\d+/);
    expect(list.sql).toMatch(/order by "generated_at" desc, "id" desc limit \$\d+ offset \$\d+/);
    expect(list.bindings).toEqual(expect.arrayContaining([7, 'containers', 10]));
  });

  it('findOwnById reads the content only when asked', async () => {
    await model.findOwnById(3, 7);
    expect(lastQuery().sql).not.toMatch(/"content"/);
    expect(lastQuery().sql).toMatch(OWN);

    await model.findOwnById(3, 7, { withContent: true });
    expect(lastQuery().sql).toMatch(/"content"/);
  });

  it('countOwn counts the kept exports of the account', async () => {
    db.fake.when(/count/, [{ count: '50' }]);
    expect(await model.countOwn(7)).toBe(50);
    expect(lastQuery().sql).toMatch(OWN);
  });
});

describe('writes', () => {
  it('create stores the filters as JSON and returns the metadata only', async () => {
    db.fake.when(/insert into "user_exports"/, [{ id: 9 }]);
    const row = await model.create({ user_id: 7, module: 'bookings', format: 'pdf', name: 'Bookings', filters: { status: 'retard' }, content: Buffer.from('x'), size_bytes: 1 });
    expect(row).toEqual({ id: 9 });
    const { sql, bindings } = lastQuery();
    expect(sql).toMatch(/returning "id", "module"/);
    expect(sql).not.toMatch(/returning .*"content"/);
    expect(bindings).toContain('{"status":"retard"}');
  });

  it('update and remove only touch an export of the account', async () => {
    await model.update(3, 7, { name: 'Mon export' });
    expect(lastQuery().sql).toMatch(/update "user_exports" set "name" = \$1 where "user_id" = \$2 and "expires_at" > CURRENT_TIMESTAMP and "id" = \$3/);

    await model.remove(3, 7);
    expect(lastQuery().sql).toMatch(/delete from "user_exports" where "id" = \$1 and "user_id" = \$2/);
  });

  it('purgeExpired deletes every file whose retention is over', async () => {
    await model.purgeExpired();
    expect(lastQuery().sql).toMatch(/delete from "user_exports" where "expires_at" <= CURRENT_TIMESTAMP/);
  });
});

describe('lookupNames', () => {
  it('reads only the requested names, never more', async () => {
    db.fake.when(/from "clients"/, [{ name: 'ALPHA' }]);
    expect(await model.lookupNames({ client_id: 4 })).toEqual({ client_id: 'ALPHA', booking_id: null, vehicle_id: null, driver_id: null });
    expect(db.fake.queries).toHaveLength(1);
  });
});

describe('findOwn — filters, sort and facets', () => {
  const listSql = () => db.fake.find(/select "id"/)[0];

  beforeEach(() => {
    db.fake.when(/count\(\*\)/, [{ count: '2' }]);
  });

  it('filters by format and by a name search, the wildcards being searched as plain characters', async () => {
    await model.findOwn(7, { format: 'xlsx', search: '100%_Parc' });

    expect(listSql().sql).toMatch(/"format" = \$\d+/);
    expect(listSql().sql).toMatch(/name ILIKE \$\d+/i);
    expect(listSql().bindings).toEqual(expect.arrayContaining(['xlsx', '%100\\%\\_Parc%']));
  });

  it('keeps only the files that expire within the warning delay', async () => {
    await model.findOwn(7, { expiring: true });

    expect(listSql().sql).toMatch(/"expires_at" < CURRENT_TIMESTAMP \+ \(\$\d+::int \* interval '1 day'\)/);
    expect(listSql().bindings).toContain(7);
  });

  it.each([
    ['recent', /order by "generated_at" desc, "id" desc/],
    ['oldest', /order by "generated_at" asc, "id" asc/],
    ['name', /order by lower\(name\) asc, "id" desc/],
    ['size', /order by "size_bytes" desc, "id" desc/],
    ['expiry', /order by "expires_at" asc, "id" desc/],
  ])('sorts by %s', async (sort, pattern) => {
    await model.findOwn(7, { sort });

    expect(listSql().sql).toMatch(pattern);
  });

  it('falls back to the most recent first for an unknown sort', async () => {
    await model.findOwn(7, { sort: 'DROP TABLE' });

    expect(listSql().sql).toMatch(/order by "generated_at" desc, "id" desc/);
  });

  it('counts the facets: per module without the module filter, per format without the format filter, and the expiring ones', async () => {
    // Les plus précises d'abord : la première correspondance répond.
    db.fake.reset();
    db.fake.when(/views_all/, [{ views_all: '9', views_xlsx: '5', views_pdf: '4', views_expiring: '2' }]);
    db.fake.when(/group by "module"/, [
      { module: 'bookings', count: '3' },
      { module: 'fuel', count: '1' },
    ]);
    db.fake.when(/group by "format"/, [
      { format: 'pdf', count: '2' },
      { format: 'xlsx', count: '2' },
    ]);
    db.fake.when(/"expires_at" < CURRENT_TIMESTAMP/, [{ count: '1' }]);
    db.fake.when(/count\(\*\)/, [{ count: '2' }]);

    const { facets } = await model.findOwn(7, { module: 'bookings', format: 'pdf', search: 'mois' });

    expect(facets).toEqual({
      by_module: { bookings: 3, fuel: 1 },
      by_format: { pdf: 2, xlsx: 2 },
      expiring: 1,
      views: { all: 9, xlsx: 5, pdf: 4, expiring: 2 },
    });
    const byModule = db.fake.find(/group by "module"/)[0];
    expect(byModule.sql).not.toMatch(/"module" = \$/);
    expect(byModule.sql).toMatch(/"format" = \$\d+/);
    expect(byModule.sql).toMatch(/name ILIKE/i);
    const byFormat = db.fake.find(/group by "format"/)[0];
    expect(byFormat.sql).not.toMatch(/"format" = \$/);
    expect(byFormat.sql).toMatch(/"module" = \$\d+/);
    // Tous les décomptes restent limités au compte et aux fichiers conservés.
    [byModule, byFormat].forEach((query) => expect(query.sql).toMatch(OWN));
  });

  it('counts the quick views (all, Excel, PDF, expiring soon) without the format and expiring filters, in one query', async () => {
    db.fake.reset();
    db.fake.when(/views_all/, [{ views_all: '9', views_xlsx: '5', views_pdf: '4', views_expiring: '2' }]);
    db.fake.when(/count\(\*\)/, [{ count: '2' }]);

    const { facets } = await model.findOwn(7, { module: 'bookings', format: 'pdf', search: 'mois', expiring: true });

    expect(facets.views).toEqual({ all: 9, xlsx: 5, pdf: 4, expiring: 2 });
    const views = db.fake.find(/views_all/);
    expect(views).toHaveLength(1);
    const { sql, bindings } = views[0];
    expect(sql).toMatch(OWN);
    expect(sql).toMatch(/"module" = \$\d+/);
    expect(sql).toMatch(/name ILIKE/i);
    // Ni le format ni « expire bientôt » ne restreignent la requête : ils ne servent qu'aux décomptes.
    const where = sql.slice(sql.indexOf(' from '));
    expect(where).not.toMatch(/"format" = \$/);
    expect(where).not.toMatch(/"expires_at" < CURRENT_TIMESTAMP/);
    expect(sql).toMatch(/filter \(where "expires_at" < CURRENT_TIMESTAMP/i);
    expect(bindings).toEqual(expect.arrayContaining(['xlsx', 'pdf', 'bookings']));
  });
});
