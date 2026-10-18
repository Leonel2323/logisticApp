const migration = require('../migrations/20261025000001_index_audit_foreign_keys');

/** Knex simulé : enregistre le SQL brut de chaque étape de migration. */
function fakeKnex() {
  const statements = [];
  return { statements, schema: { raw: jest.fn(async (sql) => statements.push(sql.replace(/\s+/g, ' ').trim())) } };
}

// Clés étrangères signalées par l'advisor Supabase (unindexed_foreign_keys).
const EXPECTED = [
  ['container_movements', 'cancelled_by'],
  ['import_file_shares', 'shared_by'],
  ['import_files', 'imported_by'],
  ['vehicle_missions', 'created_by'],
  ['vehicle_missions', 'ended_by'],
];

describe('20261025000001_index_audit_foreign_keys', () => {
  it('indexes every foreign key column left without index, only on filled rows', async () => {
    const knex = fakeKnex();
    await migration.up(knex);

    expect(knex.statements).toEqual(
      EXPECTED.map(
        ([table, column]) => `CREATE INDEX IF NOT EXISTS idx_${table}_${column} ON ${table} (${column}) WHERE ${column} IS NOT NULL;`
      )
    );
  });

  it('can be undone exactly', async () => {
    const knex = fakeKnex();
    await migration.down(knex);

    expect(knex.statements).toEqual(EXPECTED.map(([table, column]) => `DROP INDEX IF EXISTS idx_${table}_${column};`));
  });
});
