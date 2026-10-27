// Chauffeurs hors service (lot 5) : une mise hors service garde son motif, sa précision, le retour
// prévu, sa date et son auteur. « Permis expiré » n'est pas stocké : il se constate à la lecture.
// Valeurs figées ici volontairement : une migration ne doit pas changer si les constantes évoluent
// (src/constants/drivers.js est vérifié par test).

const BACKFILL_NOTE = 'Motif non renseigné (mis hors service avant le suivi des motifs).';

exports.up = async function up(knex) {
  await knex.schema.raw(`
    ALTER TABLE drivers ADD COLUMN status_reason varchar(30);
    ALTER TABLE drivers ADD COLUMN status_note varchar(500);
    ALTER TABLE drivers ADD COLUMN status_until date;
    ALTER TABLE drivers ADD COLUMN status_changed_at timestamptz;
    ALTER TABLE drivers ADD COLUMN status_changed_by integer REFERENCES users(id) ON DELETE SET NULL;
  `);

  // Les chauffeurs déjà inactifs reçoivent le motif « autre », précisé : la contrainte ci-dessous l'exige.
  await knex('drivers').where({ status: 'inactif' }).update({ status_reason: 'autre', status_note: BACKFILL_NOTE });

  await knex.schema.raw(`
    ALTER TABLE drivers ADD CONSTRAINT drivers_status_reason_check
      CHECK (status_reason IS NULL OR status_reason IN ('conge', 'suspension', 'mise_a_pied', 'indisponibilite', 'accident', 'autre'));
    ALTER TABLE drivers ADD CONSTRAINT drivers_status_reason_consistency_check
      CHECK (
        (status = 'actif' AND status_reason IS NULL AND status_note IS NULL AND status_until IS NULL)
        OR (status = 'inactif' AND status_reason IS NOT NULL AND (status_reason <> 'autre' OR status_note IS NOT NULL))
      );
    CREATE INDEX idx_drivers_status_changed_by ON drivers(status_changed_by);
  `);
};

exports.down = async function down(knex) {
  // Revenir en arrière effacerait des motifs saisis : on refuse plutôt que de les perdre en silence.
  const { rows } = await knex.raw('SELECT count(*) FILTER (WHERE status_changed_at IS NOT NULL) AS changed FROM drivers');
  if (Number(rows[0].changed) > 0) {
    throw new Error(`Rollback impossible : ${rows[0].changed} changement(s) de statut de chauffeur avec motif seraient perdus.`);
  }

  await knex.schema.raw(`
    DROP INDEX IF EXISTS idx_drivers_status_changed_by;
    ALTER TABLE drivers DROP CONSTRAINT IF EXISTS drivers_status_reason_consistency_check;
    ALTER TABLE drivers DROP CONSTRAINT IF EXISTS drivers_status_reason_check;
    ALTER TABLE drivers DROP COLUMN status_changed_by;
    ALTER TABLE drivers DROP COLUMN status_changed_at;
    ALTER TABLE drivers DROP COLUMN status_until;
    ALTER TABLE drivers DROP COLUMN status_note;
    ALTER TABLE drivers DROP COLUMN status_reason;
  `);
};
