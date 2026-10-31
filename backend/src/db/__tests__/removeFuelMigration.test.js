// Migration de retrait du carburant : SQL vérifié sur un Knex simulé (aucune base).
const migration = require('../migrations/20261105000001_remove_fuel');
const { DRAFT_RESOURCES } = require('../../constants/drafts');
const { EXPORT_MODULES } = require('../../constants/exports');

const squash = (sql) => sql.replace(/\s+/g, ' ').trim();

async function up() {
  const statements = [];
  await migration.up({ raw: jest.fn(async (sql) => statements.push(squash(sql))) });
  return statements.join('\n');
}

const listIn = (sql, constraint) =>
  sql
    .match(new RegExp(`ADD CONSTRAINT ${constraint} CHECK \\(\\w+ IN \\(([^)]+)\\)\\)`))[1]
    .match(/'([^']+)'/g)
    .map((value) => value.slice(1, -1));

describe('20261105000001_remove_fuel', () => {
  it('drops the fuel table', async () => {
    expect(await up()).toMatch(/DROP TABLE IF EXISTS fuel_transactions;/);
  });

  it('removes fuel from the draft forms and the export modules, like the code', async () => {
    const sql = await up();
    expect(sql).toMatch(/DELETE FROM form_drafts WHERE resource = 'fuel';/);
    expect(sql).toMatch(/DELETE FROM user_exports WHERE module = 'fuel';/);
    expect(listIn(sql, 'form_drafts_resource_check')).toEqual([...DRAFT_RESOURCES]);
    expect(listIn(sql, 'user_exports_module_check')).toEqual([...EXPORT_MODULES]);
    expect(sql).not.toMatch(/IN \([^)]*'fuel'/);
  });

  it('forgets the read state of the refuel notifications', async () => {
    expect(await up()).toContain(
      "DELETE FROM notification_reads WHERE notification_id LIKE 'carburant\\_suspect:%' OR notification_id LIKE 'plein\\_%';"
    );
  });

  it('deletes the rows before tightening each constraint', async () => {
    const sql = await up();
    expect(sql.indexOf("DELETE FROM form_drafts")).toBeLessThan(sql.indexOf('ADD CONSTRAINT form_drafts_resource_check'));
    expect(sql.indexOf("DELETE FROM user_exports")).toBeLessThan(sql.indexOf('ADD CONSTRAINT user_exports_module_check'));
  });

  it('refuses to roll back: the data only comes back from the backup', async () => {
    await expect(migration.down()).rejects.toThrow(/restaurez la sauvegarde/);
  });
});
