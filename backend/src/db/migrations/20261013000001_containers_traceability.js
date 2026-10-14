// Traçabilité des conteneurs (J13, étape 6) :
// - containers.created_by : auteur (un operator ne modifie que ses conteneurs non traités) ;
// - container_movements.user_id : qui a marqué le conteneur traité ;
// - annulation d'un traitement : le mouvement IN est marqué annulé (qui, quand, pourquoi),
//   jamais supprimé ;
// - au plus un mouvement IN actif par conteneur : rempart en base contre le double traitement.
// Les lignes existantes gardent un auteur inconnu (NULL).

exports.up = async function up(knex) {
  await knex.schema.alterTable('containers', (table) => {
    table.integer('created_by').references('id').inTable('users').onDelete('RESTRICT');
    table.index(['created_by'], 'idx_containers_created_by');
  });

  await knex.schema.alterTable('container_movements', (table) => {
    table.integer('user_id').references('id').inTable('users').onDelete('RESTRICT');
    table.timestamp('cancelled_at', { useTz: true });
    table.integer('cancelled_by').references('id').inTable('users').onDelete('RESTRICT');
    table.text('cancel_reason');
    table.index(['user_id'], 'idx_container_movements_user_id');
  });

  await knex.schema.raw(`
    -- Une annulation est complète (quand, qui, pourquoi) ou absente. « cancel_reason IS NOT NULL »
    -- est indispensable : length(NULL) vaut NULL, et un CHECK qui vaut NULL est satisfait.
    ALTER TABLE container_movements ADD CONSTRAINT container_movements_cancel_check CHECK (
      (cancelled_at IS NULL AND cancelled_by IS NULL AND cancel_reason IS NULL)
      OR (cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL AND cancel_reason IS NOT NULL
          AND length(trim(cancel_reason)) > 0)
    );
    CREATE UNIQUE INDEX uq_container_movements_active_in
      ON container_movements (container_id)
      WHERE movement_type = 'IN' AND cancelled_at IS NULL;
  `);
};

exports.down = async function down(knex) {
  // Revenir en arrière ferait réapparaître les traitements annulés comme actifs.
  const { count } = await knex('container_movements').whereNotNull('cancelled_at').count({ count: '*' }).first();
  if (Number(count) > 0) {
    throw new Error(`Rollback impossible : ${count} traitement(s) annulé(s) seraient perdus.`);
  }

  await knex.schema.raw(`
    DROP INDEX IF EXISTS uq_container_movements_active_in;
    ALTER TABLE container_movements DROP CONSTRAINT IF EXISTS container_movements_cancel_check;
  `);
  await knex.schema.alterTable('container_movements', (table) => {
    table.dropIndex(['user_id'], 'idx_container_movements_user_id');
    table.dropColumn('cancel_reason');
    table.dropColumn('cancelled_by');
    table.dropColumn('cancelled_at');
    table.dropColumn('user_id');
  });
  await knex.schema.alterTable('containers', (table) => {
    table.dropIndex(['created_by'], 'idx_containers_created_by');
    table.dropColumn('created_by');
  });
};
