// Journal d'audit (J13, étape 5) : qui (user_id), quoi (action), sur quoi (resource,
// resource_id), quand (created_at). Ajout seul : des triggers refusent UPDATE, DELETE et
// TRUNCATE, y compris pour un accès SQL direct.

exports.up = async function up(knex) {
  await knex.schema.createTable('audit_logs', (table) => {
    table.bigIncrements('id').primary();
    // Nul pour un échec de connexion sur un e-mail inconnu. Les comptes ne sont jamais
    // supprimés (désactivation) : RESTRICT protège l'historique.
    table.integer('user_id').references('id').inTable('users').onDelete('RESTRICT');
    table.string('action', 64).notNullable();
    table.string('resource', 64).notNullable();
    table.string('resource_id', 64);
    table.jsonb('details');
    table.string('ip', 45);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['created_at'], 'idx_audit_logs_created_at');
    table.index(['user_id', 'created_at'], 'idx_audit_logs_user_created');
    table.index(['resource', 'resource_id'], 'idx_audit_logs_resource');
    table.index(['action', 'created_at'], 'idx_audit_logs_action_created');
  });

  await knex.schema.raw(`
    CREATE FUNCTION audit_logs_append_only() RETURNS trigger AS $$
    BEGIN
      RAISE EXCEPTION 'Le journal d''audit est en ajout seul : % interdit.', TG_OP
        USING ERRCODE = 'insufficient_privilege';
    END;
    $$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_audit_logs_no_update_delete
      BEFORE UPDATE OR DELETE ON audit_logs
      FOR EACH ROW EXECUTE FUNCTION audit_logs_append_only();

    CREATE TRIGGER trg_audit_logs_no_truncate
      BEFORE TRUNCATE ON audit_logs
      FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_append_only();
  `);
};

// Le retour arrière supprime le journal : réservé au développement.
exports.down = async function down(knex) {
  await knex.schema.raw(`
    DROP TRIGGER IF EXISTS trg_audit_logs_no_truncate ON audit_logs;
    DROP TRIGGER IF EXISTS trg_audit_logs_no_update_delete ON audit_logs;
    DROP FUNCTION IF EXISTS audit_logs_append_only();
  `);
  await knex.schema.dropTableIfExists('audit_logs');
};
