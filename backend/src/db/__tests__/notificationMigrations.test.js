const fs = require('fs');
const path = require('path');
const hardening = require('../migrations/20261020000001_security_hardening');
const reads = require('../migrations/20261020000002_create_notification_reads');
const { NOTIFICATION_ID_PATTERN } = require('../../constants/notifications');

/** Knex simulé : enregistre le SQL brut de chaque étape de migration. */
function fakeKnex() {
  const statements = [];
  return { statements, schema: { raw: jest.fn(async (sql) => statements.push(sql.replace(/\s+/g, ' ').trim())) } };
}

describe('20261020000001_security_hardening', () => {
  it('protects the audit log from the public REST API and pins the search_path of every trigger function', async () => {
    const knex = fakeKnex();
    await hardening.up(knex);

    expect(knex.statements[0]).toBe('ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;');
    hardening.TRIGGER_FUNCTIONS.forEach((name) =>
      expect(knex.statements).toContain(`ALTER FUNCTION public.${name}() SET search_path = public, pg_temp;`)
    );
    expect(hardening.TRIGGER_FUNCTIONS).toHaveLength(5);
  });

  it('can be undone exactly', async () => {
    const knex = fakeKnex();
    await hardening.down(knex);

    expect(knex.statements.at(-1)).toBe('ALTER TABLE audit_logs DISABLE ROW LEVEL SECURITY;');
    expect(knex.statements.filter((sql) => sql.endsWith('RESET search_path;'))).toHaveLength(5);
  });
});

describe('20261020000002_create_notification_reads', () => {
  it('creates one read per account and notification, deleted with the account, hidden from the REST API', async () => {
    const knex = fakeKnex();
    await reads.up(knex);
    const [sql] = knex.statements;

    expect(sql).toMatch(/user_id integer NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/);
    expect(sql).toMatch(/CONSTRAINT notification_reads_pkey PRIMARY KEY \(user_id, notification_id\)/);
    expect(sql).toMatch(/read_at timestamptz NOT NULL DEFAULT now\(\)/);
    expect(sql).toMatch(/ALTER TABLE notification_reads ENABLE ROW LEVEL SECURITY;/);
  });

  it('checks the id format in the database exactly like the application', () => {
    const source = fs.readFileSync(path.join(__dirname, '../migrations/20261020000002_create_notification_reads.js'), 'utf8');
    const format = source.match(/const ID_FORMAT = '([^']+)';/)[1];

    expect(format).toBe(NOTIFICATION_ID_PATTERN.source);
  });
});
