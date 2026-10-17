const db = require('../config/db');

const TABLE = 'form_drafts';

// Brouillons de création, toujours lus et écrits pour un compte précis : aucune fonction ne
// touche au brouillon d'un autre compte.

const SUMMARY = ['id', 'resource', 'label', 'created_at', 'updated_at'];
const LIST_LIMIT = 200;

/** Brouillons du compte pour les formulaires donnés, les plus récents d'abord (sans la saisie). */
async function listForUser(userId, resources) {
  if (resources.length === 0) return [];
  return db(TABLE)
    .where({ user_id: userId })
    .whereIn('resource', resources)
    .select(SUMMARY)
    .orderBy([
      { column: 'updated_at', order: 'desc' },
      { column: 'id', order: 'desc' },
    ])
    .limit(LIST_LIMIT);
}

/** Un brouillon du compte, saisie comprise ; undefined s'il n'existe pas ou n'est pas à lui. */
async function findOwned(id, userId) {
  return db(TABLE).where({ id, user_id: userId }).select([...SUMMARY, 'data']).first();
}

async function countFor(userId, resource) {
  const { count } = await db(TABLE).where({ user_id: userId, resource }).count({ count: '*' }).first();
  return Number(count);
}

async function create({ userId, resource, label, data }) {
  const [draft] = await db(TABLE)
    .insert({ user_id: userId, resource, label, data: JSON.stringify(data) })
    .returning([...SUMMARY, 'data']);
  return draft;
}

/** Modifie un brouillon du compte ; undefined s'il n'existe pas ou n'est pas à lui. */
async function update(id, userId, changes) {
  const row = {};
  if (changes.label !== undefined) row.label = changes.label;
  if (changes.data !== undefined) row.data = JSON.stringify(changes.data);
  const [draft] = await db(TABLE).where({ id, user_id: userId }).update(row).returning([...SUMMARY, 'data']);
  return draft;
}

/** Supprime un brouillon du compte ; false s'il n'existe pas ou n'est pas à lui. */
async function remove(id, userId) {
  const deleted = await db(TABLE).where({ id, user_id: userId }).del();
  return deleted > 0;
}

module.exports = { listForUser, findOwned, countFor, create, update, remove };
