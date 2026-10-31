// « Mes téléchargements » (lot 4) : la facturation s'exporte aussi (dossiers DEB, factures). Le CHECK de
// user_exports.module liste les modules exportables : il est remplacé par la liste complète.
// Valeurs figées ici volontairement (src/constants/exports.js est vérifié par test).

const MODULES_BEFORE = ['bookings', 'containers', 'clients', 'vehicles', 'drivers', 'fuel'];
const MODULES = [...MODULES_BEFORE, 'billing_files', 'invoices'];

const sqlList = (values) => values.map((value) => `'${value}'`).join(', ');
const check = (modules) => `
  ALTER TABLE user_exports DROP CONSTRAINT user_exports_module_check;
  ALTER TABLE user_exports ADD CONSTRAINT user_exports_module_check CHECK (module IN (${sqlList(modules)}));
`;

exports.up = async function up(knex) {
  await knex.raw(check(MODULES));
};

exports.down = async function down(knex) {
  // Les fichiers déjà générés pour la facturation seraient orphelins : on refuse de revenir en arrière s'il y en a.
  const { rows } = await knex.raw(`SELECT count(*) AS count FROM user_exports WHERE module NOT IN (${sqlList(MODULES_BEFORE)})`);
  const count = Number(rows?.[0]?.count ?? 0);
  if (count > 0) throw new Error(`Rollback impossible : ${count} téléchargement(s) de facturation seraient perdus.`);
  await knex.raw(check(MODULES_BEFORE));
};
