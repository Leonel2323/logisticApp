// Durcissement (alertes du conseiller sécurité Supabase) :
// - audit_logs était la seule table de public sans RLS : avec la clé publique (anon), l'API REST
//   de Supabase permettait de lire tout le journal d'audit (auteurs, e-mails, adresses IP).
//   RLS activée sans politique : l'API REST ne voit plus rien ; le backend, propriétaire de la
//   table (postgres), n'est pas concerné, comme pour les 15 autres tables déjà protégées ainsi.
// - fonctions de triggers sans search_path figé : un schéma ajouté au chemin pourrait détourner
//   les objets qu'elles appellent. Même réglage que set_updated_at.

const TRIGGER_FUNCTIONS = [
  'audit_logs_append_only',
  'cash_transactions_append_only',
  'cash_transactions_check_reversal',
  'container_movements_append_only',
  'container_movements_no_truncate',
];

exports.up = async function up(knex) {
  await knex.schema.raw('ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;');
  for (const name of TRIGGER_FUNCTIONS) {
    await knex.schema.raw(`ALTER FUNCTION public.${name}() SET search_path = public, pg_temp;`);
  }
};

exports.down = async function down(knex) {
  for (const name of TRIGGER_FUNCTIONS) {
    await knex.schema.raw(`ALTER FUNCTION public.${name}() RESET search_path;`);
  }
  await knex.schema.raw('ALTER TABLE audit_logs DISABLE ROW LEVEL SECURITY;');
};

exports.TRIGGER_FUNCTIONS = TRIGGER_FUNCTIONS;
