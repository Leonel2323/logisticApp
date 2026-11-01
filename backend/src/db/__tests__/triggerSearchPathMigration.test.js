// search_path figé des fonctions de triggers créées ou remplacées après la migration de sécurité du
// 2026-10-20 (alerte « Function Search Path Mutable » de Supabase) : SQL vérifié sur un Knex simulé.
const migration = require('../migrations/20261108000001_trigger_search_path');

const FUNCTIONS = [
  'container_movements_append_only',
  'exit_documents_immutable',
  'app_settings_append_only',
  'billing_items_lock',
  'billing_files_guard',
  'billing_file_containers_open',
  'billing_file_lines_check',
  'invoices_guard',
  'invoice_lines_frozen',
  'client_receipts_guard',
];

async function run(direction) {
  const statements = [];
  await migration[direction]({ schema: { raw: jest.fn(async (sql) => statements.push(sql)) } });
  return statements;
}

describe('20261108000001_trigger_search_path', () => {
  it('fixes the search_path of each flagged trigger function to public, then pg_temp', async () => {
    expect(await run('up')).toEqual(FUNCTIONS.map((name) => `ALTER FUNCTION public.${name}() SET search_path = public, pg_temp;`));
  });

  it('gives each function its former (mutable) search_path back', async () => {
    expect(await run('down')).toEqual(FUNCTIONS.map((name) => `ALTER FUNCTION public.${name}() RESET search_path;`));
  });
});
