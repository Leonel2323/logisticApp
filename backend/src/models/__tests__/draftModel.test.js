// Requêtes des brouillons, vérifiées sur le SQL PostgreSQL réellement compilé par Knex :
// chaque lecture ou écriture est bornée au compte (user_id).
jest.mock('../../config/db', () => require('../../../test/fakeDb').createFakeDb());

const db = require('../../config/db');
const draftModel = require('../draftModel');

afterEach(() => db.fake.reset());

const DRAFTS = /"form_drafts"/;

describe('draftModel', () => {
  it('lists the account drafts without their content, newest first', async () => {
    await draftModel.listForUser(4, ['bookings', 'drivers']);

    const { sql, bindings } = db.fake.find(DRAFTS)[0];
    expect(sql).toMatch(/where "user_id" = \$1 and "resource" in \(\$2, \$3\)/);
    expect(sql).not.toMatch(/"data"/);
    expect(sql).toMatch(/order by "updated_at" desc, "id" desc/);
    expect(bindings.slice(0, 3)).toEqual([4, 'bookings', 'drivers']);
  });

  it('does not query the database when no form is allowed', async () => {
    await expect(draftModel.listForUser(4, [])).resolves.toEqual([]);
    expect(db.fake.sql()).toHaveLength(0);
  });

  it('reads, updates and deletes only a draft of the account', async () => {
    db.fake.when(/^delete/, () => [{}]);
    await draftModel.findOwned(12, 4);
    await draftModel.update(12, 4, { data: { a: 1 } });
    await draftModel.remove(12, 4);

    db.fake.find(DRAFTS).forEach(({ sql, bindings }) => {
      expect(sql).toMatch(/"id" = \$\d+ and "user_id" = \$\d+/);
      expect(bindings).toEqual(expect.arrayContaining([12, 4]));
    });
    expect(db.fake.find(DRAFTS)).toHaveLength(3);
  });

  it('stores the entry as JSON and only the fields sent', async () => {
    await draftModel.update(12, 4, { data: { client_id: 5 } });

    const { sql, bindings } = db.fake.find(/^update/)[0];
    expect(sql).toMatch(/set "data" = \$1 where/);
    expect(bindings[0]).toBe('{"client_id":5}');
  });
});
