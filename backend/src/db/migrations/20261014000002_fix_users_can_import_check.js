// Correctif de users_can_import_supervisor_check (migration 20261011000001) : avec un rôle
// NULL, « can_import = false OR role = 'supervisor' » vaut NULL quand can_import est vrai, et un
// CHECK qui vaut NULL est satisfait. La délégation doit exiger explicitement un supervisor.

exports.up = async function up(knex) {
  const { count } = await knex('users').where({ can_import: true }).whereNot({ role: 'supervisor' }).orWhere((qb) => {
    qb.where({ can_import: true }).whereNull('role');
  }).count({ count: '*' }).first();
  if (Number(count) > 0) {
    throw new Error(`${count} compte(s) délégué(s) sans être supervisor : corriger avant la migration.`);
  }

  await knex.schema.raw(`
    ALTER TABLE users DROP CONSTRAINT users_can_import_supervisor_check;
    ALTER TABLE users ADD CONSTRAINT users_can_import_supervisor_check
      CHECK (can_import = false OR (role IS NOT NULL AND role = 'supervisor'));
  `);
};

exports.down = async function down(knex) {
  await knex.schema.raw(`
    ALTER TABLE users DROP CONSTRAINT users_can_import_supervisor_check;
    ALTER TABLE users ADD CONSTRAINT users_can_import_supervisor_check
      CHECK (can_import = false OR role = 'supervisor');
  `);
};
