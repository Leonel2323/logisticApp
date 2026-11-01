// search_path figé (public, pg_temp) des fonctions de triggers signalées par Supabase (« Function Search Path
// Mutable »), comme la migration de sécurité du 2026-10-20 l'a fait pour les autres : un schéma ajouté au
// chemin ne peut pas détourner une table ou une fonction appelée par un trigger. Toutes ces fonctions
// n'utilisent que des tables du schéma public : comportement inchangé.
// Attention : CREATE OR REPLACE FUNCTION remet le search_path à zéro (c'est ce qui est arrivé aux deux
// premières) ; une migration qui remplace une de ces fonctions doit le refixer.
// Sauvegarde complète faite avant (npm run backup:db).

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

exports.up = async function up(knex) {
  for (const name of FUNCTIONS) {
    await knex.schema.raw(`ALTER FUNCTION public.${name}() SET search_path = public, pg_temp;`);
  }
};

exports.down = async function down(knex) {
  for (const name of FUNCTIONS) {
    await knex.schema.raw(`ALTER FUNCTION public.${name}() RESET search_path;`);
  }
};
