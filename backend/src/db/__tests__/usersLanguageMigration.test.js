const migration = require('../migrations/20261027000001_users_language');
const { LANGUAGES, DEFAULT_LANGUAGE } = require('../../constants/languages');

const squash = (sql) => sql.replace(/\s+/g, ' ').trim();

function fakeKnex() {
  const statements = [];
  const raw = jest.fn(async (sql) => statements.push(squash(sql)));
  return { statements, raw };
}

describe('20261027000001_users_language', () => {
  it('adds the language of each account, French for the existing ones', async () => {
    const knex = fakeKnex();
    await migration.up(knex);

    expect(knex.statements[0]).toBe("ALTER TABLE users ADD COLUMN language varchar(2) NOT NULL DEFAULT 'fr'");
  });

  it('only allows the languages of the application, in the database too', async () => {
    const knex = fakeKnex();
    await migration.up(knex);

    const check = knex.statements.find((sql) => sql.includes('users_language_check'));
    expect(check).toBe("ALTER TABLE users ADD CONSTRAINT users_language_check CHECK (language IN ('fr', 'en'))");
    // Les constantes de l'application ne dérivent pas de la contrainte.
    const values = check.match(/IN \(([^)]+)\)/)[1].match(/'([^']+)'/g).map((value) => value.slice(1, -1));
    expect(values).toEqual([...LANGUAGES]);
    expect(knex.statements[0]).toContain(`DEFAULT '${DEFAULT_LANGUAGE}'`);
  });

  it('can be undone exactly', async () => {
    const knex = fakeKnex();
    await migration.down(knex);

    expect(knex.statements).toEqual([
      'ALTER TABLE users DROP CONSTRAINT IF EXISTS users_language_check',
      'ALTER TABLE users DROP COLUMN IF EXISTS language',
    ]);
  });

  it('has frozen constants', () => {
    expect(Object.isFrozen(LANGUAGES)).toBe(true);
    expect(LANGUAGES).toEqual(['fr', 'en']);
    expect(DEFAULT_LANGUAGE).toBe('fr');
  });
});
