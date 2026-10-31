// Retrait du module carburant (décision du 2026-10-28, avancée de janvier 2027) : la table fuel_transactions
// disparaît (index, séquence et déclencheur avec elle), et « fuel » quitte les listes des brouillons et des
// téléchargements. Sauvegarde complète faite avant (npm run backup:db).
// Valeurs figées ici volontairement (src/constants/drafts.js et exports.js sont vérifiés par test).

const DRAFT_FORMS = ['bookings', 'containers', 'clients', 'vehicles', 'drivers', 'billing_files'];
const EXPORT_MODULES = ['bookings', 'containers', 'clients', 'vehicles', 'drivers', 'billing_files', 'invoices'];

const sqlList = (values) => values.map((value) => `'${value}'`).join(', ');

exports.up = async function up(knex) {
  await knex.raw(`
    DELETE FROM form_drafts WHERE resource = 'fuel';
    ALTER TABLE form_drafts DROP CONSTRAINT form_drafts_resource_check;
    ALTER TABLE form_drafts ADD CONSTRAINT form_drafts_resource_check CHECK (resource IN (${sqlList(DRAFT_FORMS)}));

    DELETE FROM user_exports WHERE module = 'fuel';
    ALTER TABLE user_exports DROP CONSTRAINT user_exports_module_check;
    ALTER TABLE user_exports ADD CONSTRAINT user_exports_module_check CHECK (module IN (${sqlList(EXPORT_MODULES)}));

    -- Notifications lues des pleins (suspects, modifiés, supprimés) : elles ne reparaîtront plus.
    DELETE FROM notification_reads WHERE notification_id LIKE 'carburant\\_suspect:%' OR notification_id LIKE 'plein\\_%';

    DROP TABLE IF EXISTS fuel_transactions;
  `);
};

exports.down = async function down() {
  // Les transactions supprimées ne reviennent que par la sauvegarde : un retour arrière recréerait une table
  // vide pour un module dont le code n'existe plus.
  throw new Error('Rollback impossible : le module carburant est retiré ; restaurez la sauvegarde faite avant le retrait.');
};

exports.DRAFT_FORMS = DRAFT_FORMS;
exports.EXPORT_MODULES = EXPORT_MODULES;
