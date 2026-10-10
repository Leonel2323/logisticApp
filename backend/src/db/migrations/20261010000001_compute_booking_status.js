// Le statut d'un booking est désormais calculé (bookingModel.STATUS_SQL) à partir
// de ses conteneurs et de sa date de fin. La colonne saisie à la main, jamais mise
// à jour, contredisait les données (ex. « clôturé » avec des conteneurs restants) :
// on la supprime avec sa contrainte et son index.
exports.up = async function (knex) {
  await knex.schema.raw('DROP INDEX IF EXISTS idx_bookings_status;');
  await knex.schema.raw('ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_status_check;');
  await knex.schema.alterTable('bookings', (t) => {
    t.dropColumn('status');
  });
};

// Recrée la colonne et la remplit avec le statut calculé au moment du rollback.
exports.down = async function (knex) {
  await knex.schema.alterTable('bookings', (t) => {
    t.string('status', 50).defaultTo('en_cours');
  });
  await knex.schema.raw(`
    UPDATE bookings b SET status = (
      SELECT CASE
               WHEN COUNT(x.id) > 0 AND COUNT(x.id) FILTER (WHERE NOT x.is_processed) = 0 THEN 'cloture'
               WHEN COUNT(x.id) FILTER (WHERE NOT x.is_processed) > 0
                    AND b.end_date < (now() AT TIME ZONE 'Africa/Douala')::date THEN 'retard'
               ELSE 'en_cours'
             END
        FROM containers x WHERE x.booking_id = b.id
    );
  `);
  await knex.schema.raw(`
    ALTER TABLE bookings ADD CONSTRAINT bookings_status_check
      CHECK (status IS NULL OR status IN ('en_cours', 'cloture', 'retard'));
  `);
  await knex.schema.raw('CREATE INDEX idx_bookings_status ON bookings(status);');
};
