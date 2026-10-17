// Bookings (améliorations FORTRANS, lot 1) :
// - planned_quantity : nombre de conteneurs prévus par la réservation (QTE_BK). Facultatif en
//   base : les bookings existants (et les anciens fichiers Excel) n'en ont pas ; pour eux, le
//   prévu reste le nombre de conteneurs rattachés (comportement inchangé). L'application
//   l'exige à la création (Joi) ;
// - created_by : auteur du booking (notification quand un autre compte le modifie). Repris du
//   journal d'audit pour les bookings créés dans l'application ; vide pour les imports.
// Aucune donnée supprimée ni réécrite, hormis l'auteur retrouvé dans le journal.
// Valeurs figées ici volontairement : une migration ne doit pas changer si les constantes
// évoluent (src/constants/bookings.js est vérifié par test).

const PLANNED_QUANTITY_MAX = 9999;

exports.up = async function up(knex) {
  await knex.schema.raw(`
    ALTER TABLE bookings ADD COLUMN planned_quantity integer;
    ALTER TABLE bookings ADD CONSTRAINT bookings_planned_quantity_check
      CHECK (planned_quantity IS NULL OR planned_quantity BETWEEN 1 AND ${PLANNED_QUANTITY_MAX});

    ALTER TABLE bookings ADD COLUMN created_by integer;
    ALTER TABLE bookings ADD CONSTRAINT bookings_created_by_foreign
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT;
    CREATE INDEX idx_bookings_created_by ON bookings(created_by);

    UPDATE bookings b
       SET created_by = a.user_id
      FROM audit_logs a
     WHERE a.action = 'booking.create'
       AND a.resource = 'bookings'
       AND a.resource_id = b.id::text
       AND a.user_id IS NOT NULL
       AND b.created_by IS NULL;
  `);
};

exports.down = async function down(knex) {
  await knex.schema.raw(`
    DROP INDEX IF EXISTS idx_bookings_created_by;
    ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_created_by_foreign;
    ALTER TABLE bookings DROP COLUMN IF EXISTS created_by;
    ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_planned_quantity_check;
    ALTER TABLE bookings DROP COLUMN IF EXISTS planned_quantity;
  `);
};
