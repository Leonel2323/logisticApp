// Rôles et permissions (J13, étape 2) :
// - rôle viewer (lecture seule) ;
// - is_active : un compte est désactivé, jamais supprimé (historique d'audit) ;
// - can_import : import Excel délégué par l'admin, réservé aux supervisors ;
// - must_change_password : mot de passe temporaire à changer à la première connexion.

exports.up = async function up(knex) {
  await knex.schema.alterTable('users', (table) => {
    table.boolean('is_active').notNullable().defaultTo(true);
    table.boolean('can_import').notNullable().defaultTo(false);
    table.boolean('must_change_password').notNullable().defaultTo(false);
  });

  await knex.schema.raw(`
    ALTER TABLE users DROP CONSTRAINT users_role_check;
    ALTER TABLE users ADD CONSTRAINT users_role_check
      CHECK (role IS NULL OR role IN ('admin', 'supervisor', 'operator', 'viewer'));
    -- Délégation réservée aux supervisors : un changement de rôle doit retirer le flag.
    ALTER TABLE users ADD CONSTRAINT users_can_import_supervisor_check
      CHECK (can_import = false OR role = 'supervisor');
  `);
};

exports.down = async function down(knex) {
  // Revenir en arrière supprimerait silencieusement des droits : on refuse tant que
  // des comptes viewer existent (à convertir ou désactiver d'abord).
  const { count } = await knex('users').where({ role: 'viewer' }).count({ count: '*' }).first();
  if (Number(count) > 0) {
    throw new Error(`Rollback impossible : ${count} compte(s) viewer existent. Changez leur rôle avant de revenir en arrière.`);
  }

  await knex.schema.raw(`
    ALTER TABLE users DROP CONSTRAINT users_can_import_supervisor_check;
    ALTER TABLE users DROP CONSTRAINT users_role_check;
    ALTER TABLE users ADD CONSTRAINT users_role_check
      CHECK (role IS NULL OR role IN ('admin', 'supervisor', 'operator'));
  `);

  await knex.schema.alterTable('users', (table) => {
    table.dropColumn('must_change_password');
    table.dropColumn('can_import');
    table.dropColumn('is_active');
  });
};
