// Migration de nettoyage des données (audit du 2026-11-01, décisions D3 et D4) : SQL vérifié sur un Knex
// simulé (aucune base).
const migration = require('../migrations/20261107000001_data_cleanup_audit');

const squash = (sql) => sql.replace(/\s+/g, ' ').trim();

async function run(direction) {
  const statements = [];
  await migration[direction]({ raw: jest.fn(async (sql) => statements.push(squash(sql))) });
  return statements.join('\n');
}

describe('20261107000001_data_cleanup_audit — up', () => {
  it('lifts the append-only protection for this transaction only', async () => {
    expect(await run('up')).toMatch(/^SELECT set_config\('sobro\.allow_history_reset', 'on', true\);/);
  });

  it('marks the 14 exits of April 2026 recorded without author on 9 October as recovered history', async () => {
    const sql = await run('up');
    expect(sql).toContain(
      "UPDATE container_movements SET source = 'migration' WHERE id BETWEEN 3 AND 16 AND source = 'app' AND movement_type = 'OUT' AND user_id IS NULL AND driver_id IS NULL AND created_at < '2026-10-10';"
    );
  });

  it('never touches movement 204, entered in the application by a user', async () => {
    expect(await run('up')).not.toMatch(/\b204\b/);
  });

  it('deletes the test container MSCUTEST and its arrival only while nothing else refers to it', async () => {
    const sql = await run('up');
    const guard = /c\.id = 5534 AND c\.container_number = 'MSCUTEST'/;
    expect(sql).toMatch(/DELETE FROM container_movements m USING containers c WHERE m\.container_id = c\.id AND c\.id = 5534 AND c\.container_number = 'MSCUTEST'/);
    expect(sql).toMatch(/DELETE FROM containers c WHERE c\.id = 5534 AND c\.container_number = 'MSCUTEST'/);
    for (const table of ['exit_documents', 'vehicle_missions', 'billing_file_containers', 'sales']) {
      expect(sql).toContain(`NOT EXISTS (SELECT 1 FROM ${table} r WHERE r.container_id = c.id)`);
    }
    expect(sql).toContain('NOT EXISTS (SELECT 1 FROM container_movements r WHERE r.container_id = c.id)');
    expect(sql.match(guard)).not.toBeNull();
    expect(sql.indexOf('DELETE FROM container_movements')).toBeLessThan(sql.indexOf('DELETE FROM containers'));
  });
});

describe('20261107000001_data_cleanup_audit — down', () => {
  it('gives the 14 exits their former source back', async () => {
    const sql = await run('down');
    expect(sql).toMatch(/^SELECT set_config\('sobro\.allow_history_reset', 'on', true\);/);
    expect(sql).toContain(
      "UPDATE container_movements SET source = 'app' WHERE id BETWEEN 3 AND 16 AND source = 'migration' AND movement_type = 'OUT' AND user_id IS NULL AND driver_id IS NULL AND created_at < '2026-10-10';"
    );
  });

  it('puts the test container back with its arrival, only where its booking exists and it is absent', async () => {
    const sql = await run('down');
    expect(sql).toMatch(/INSERT INTO containers \(.+\) SELECT 5534, 'MSCUTEST', '10FT', 'VIDE', 'DIVERS', 1417,/);
    expect(sql).toContain("WHERE EXISTS (SELECT 1 FROM bookings WHERE id = 1417) AND NOT EXISTS (SELECT 1 FROM containers WHERE id = 5534 OR container_number = 'MSCUTEST');");
    expect(sql).toMatch(/INSERT INTO container_movements \(.+\) SELECT 10526, 5534, 'IN', '2026-10-30T12:24:00\+00:00'/);
    expect(sql.indexOf('INSERT INTO containers')).toBeLessThan(sql.indexOf('INSERT INTO container_movements'));
  });
});
