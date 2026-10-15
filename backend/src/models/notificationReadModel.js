const db = require('../config/db');

const TABLE = 'notification_reads';

// État « lu » des notifications, par compte (étape 2). Les notifications elles-mêmes sont
// calculées à la lecture : cette table ne garde que les lectures.

/** Heure de lecture de chacune des notifications données (absentes : non lues). */
async function findReadAt(userId, ids) {
  if (ids.length === 0) return new Map();
  const rows = await db(TABLE).where({ user_id: userId }).whereIn('notification_id', ids).select('notification_id', 'read_at');
  return new Map(rows.map((row) => [row.notification_id, row.read_at]));
}

/** Marque comme lues ; une notification déjà lue garde sa première heure de lecture. */
async function markRead(userId, ids) {
  if (ids.length === 0) return;
  await db(TABLE)
    .insert(ids.map((id) => ({ user_id: userId, notification_id: id })))
    .onConflict(['user_id', 'notification_id'])
    .ignore();
}

/**
 * Oublie les lectures de notifications disparues, lues avant `before` : la table ne grossit
 * jamais sans fin, et une notification absente peu de temps revient toujours lue.
 * Pas de retour à « non lue » : aucune lecture n'est effacée à la demande.
 */
async function prune(userId, currentIds, before) {
  const query = db(TABLE).where({ user_id: userId });
  if (currentIds.length > 0) query.whereNotIn('notification_id', currentIds);
  await query.where('read_at', '<', before).del();
}

module.exports = { findReadAt, markRead, prune };
