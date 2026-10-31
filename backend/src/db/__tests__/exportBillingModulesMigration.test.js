// Migration des modules exportables de la facturation : SQL vérifié sur un Knex simulé (aucune base).
const migration = require('../migrations/20261104000001_export_billing_modules');

const squash = (sql) => sql.replace(/\s+/g, ' ').trim();

function fakeKnex(rows = [{ count: 0 }]) {
  const statements = [];
  const raw = jest.fn(async (sql) => {
    statements.push(squash(sql));
    return { rows };
  });
  return { statements, raw };
}

const run = async (direction, rows) => {
  const knex = fakeKnex(rows);
  await migration[direction](knex);
  return knex.statements.join('\n');
};

const modulesIn = (sql) => sql.match(/CHECK \(module IN \(([^)]+)\)\)/)[1].match(/'([^']+)'/g).map((value) => value.slice(1, -1));

describe('20261104000001_export_billing_modules', () => {
  it('replaces the module CHECK with the list of its time, billing included', async () => {
    const sql = await run('up');
    expect(sql).toMatch(/DROP CONSTRAINT user_exports_module_check/);
    expect(modulesIn(sql)).toEqual(['bookings', 'containers', 'clients', 'vehicles', 'drivers', 'fuel', 'billing_files', 'invoices']);
    modulesIn(sql).forEach((name) => expect(name.length).toBeLessThanOrEqual(20));
  });

  it('refuses to roll back once a billing export exists, and restores the six modules otherwise', async () => {
    await expect(run('down', [{ count: '3' }])).rejects.toThrow(/3 téléchargement/);
    const sql = await run('down');
    expect(modulesIn(sql)).toEqual(['bookings', 'containers', 'clients', 'vehicles', 'drivers', 'fuel']);
  });
});
