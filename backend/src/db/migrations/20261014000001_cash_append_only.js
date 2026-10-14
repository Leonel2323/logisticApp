// Caisse en ajout seul (J13, étape 7) :
// - aucune écriture ne se modifie ni ne se supprime (triggers, même en SQL direct) ;
// - une erreur se corrige par une contre-écriture : liée à l'originale (unique), motif
//   obligatoire, même montant et type opposé, jamais la contre-écriture d'une contre-écriture ;
// - chaque écriture a un auteur (created_by) ; balance_after est calculé par le serveur.
// La table était vide au moment de cette migration (vérifié) : created_by peut être NOT NULL.

exports.up = async function up(knex) {
  const { count } = await knex('cash_transactions').count({ count: '*' }).first();
  if (Number(count) > 0) {
    throw new Error(`Migration prévue pour une caisse vide : ${count} écriture(s) présente(s) sans auteur ni solde vérifié.`);
  }

  await knex.schema.alterTable('cash_transactions', (table) => {
    table.integer('created_by').notNullable().references('id').inTable('users').onDelete('RESTRICT');
    table.integer('reversal_of').unique('uq_cash_transactions_reversal_of').references('id').inTable('cash_transactions').onDelete('RESTRICT');
    table.text('reversal_reason');
    table.index(['created_by'], 'idx_cash_transactions_created_by');
  });

  await knex.schema.raw(`
    ALTER TABLE cash_transactions ALTER COLUMN balance_after SET NOT NULL;
    ALTER TABLE cash_transactions ALTER COLUMN created_at SET NOT NULL;

    -- Une contre-écriture a toujours un motif ; une écriture ordinaire n'en a pas.
    -- « reversal_reason IS NOT NULL » est indispensable : length(NULL) vaut NULL, et un CHECK
    -- qui vaut NULL est satisfait.
    ALTER TABLE cash_transactions ADD CONSTRAINT cash_transactions_reversal_check CHECK (
      (reversal_of IS NULL AND reversal_reason IS NULL)
      OR (reversal_of IS NOT NULL AND reversal_reason IS NOT NULL AND length(trim(reversal_reason)) > 0)
    );

    CREATE FUNCTION cash_transactions_append_only() RETURNS trigger AS $$
    BEGIN
      RAISE EXCEPTION 'La caisse est en ajout seul : % interdit (corriger par une contre-écriture).', TG_OP
        USING ERRCODE = 'insufficient_privilege';
    END;
    $$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_cash_transactions_no_update_delete
      BEFORE UPDATE OR DELETE ON cash_transactions
      FOR EACH ROW EXECUTE FUNCTION cash_transactions_append_only();

    CREATE TRIGGER trg_cash_transactions_no_truncate
      BEFORE TRUNCATE ON cash_transactions
      FOR EACH STATEMENT EXECUTE FUNCTION cash_transactions_append_only();

    -- Une contre-écriture reprend le montant de l'originale, en sens inverse, et ne vise
    -- jamais elle-même une contre-écriture.
    CREATE FUNCTION cash_transactions_check_reversal() RETURNS trigger AS $$
    DECLARE
      original cash_transactions%ROWTYPE;
    BEGIN
      IF NEW.reversal_of IS NULL THEN
        RETURN NEW;
      END IF;
      SELECT * INTO original FROM cash_transactions WHERE id = NEW.reversal_of;
      IF original.reversal_of IS NOT NULL THEN
        RAISE EXCEPTION 'Une contre-écriture ne peut pas elle-même être contre-passée.'
          USING ERRCODE = 'check_violation';
      END IF;
      IF NEW.amount <> original.amount OR NEW.transaction_type = original.transaction_type THEN
        RAISE EXCEPTION 'Une contre-écriture doit reprendre le montant de l''écriture d''origine, en sens inverse.'
          USING ERRCODE = 'check_violation';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_cash_transactions_check_reversal
      BEFORE INSERT ON cash_transactions
      FOR EACH ROW EXECUTE FUNCTION cash_transactions_check_reversal();
  `);
};

// Retour arrière : réservé au développement, sur une caisse vide.
exports.down = async function down(knex) {
  const { count } = await knex('cash_transactions').count({ count: '*' }).first();
  if (Number(count) > 0) {
    throw new Error(`Rollback impossible : ${count} écriture(s) de caisse perdraient leur auteur et leurs contre-écritures.`);
  }

  await knex.schema.raw(`
    DROP TRIGGER IF EXISTS trg_cash_transactions_check_reversal ON cash_transactions;
    DROP FUNCTION IF EXISTS cash_transactions_check_reversal();
    DROP TRIGGER IF EXISTS trg_cash_transactions_no_truncate ON cash_transactions;
    DROP TRIGGER IF EXISTS trg_cash_transactions_no_update_delete ON cash_transactions;
    DROP FUNCTION IF EXISTS cash_transactions_append_only();
    ALTER TABLE cash_transactions DROP CONSTRAINT IF EXISTS cash_transactions_reversal_check;
    ALTER TABLE cash_transactions ALTER COLUMN created_at DROP NOT NULL;
    ALTER TABLE cash_transactions ALTER COLUMN balance_after DROP NOT NULL;
  `);
  await knex.schema.alterTable('cash_transactions', (table) => {
    table.dropIndex(['created_by'], 'idx_cash_transactions_created_by');
    table.dropUnique(['reversal_of'], 'uq_cash_transactions_reversal_of');
    table.dropColumn('reversal_reason');
    table.dropColumn('reversal_of');
    table.dropColumn('created_by');
  });
};
