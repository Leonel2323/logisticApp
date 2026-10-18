const db = require('../config/db');
const { escapeLike } = require('../utils/pagination');

const TABLE = 'import_files';
const SHARES = 'import_file_shares';

// Colonnes d'un fichier hors contenu : une liste ne lit jamais les octets (jusqu'à 5 Mo chacun).
const META_COLUMNS = [
  'f.id',
  'f.file_name',
  'f.kind',
  'f.mime_type',
  'f.size_bytes',
  'f.status',
  'f.error',
  'f.result',
  'f.uploaded_by',
  'f.imported_by',
  'f.imported_at',
  'f.created_at',
  'u.full_name as uploaded_by_name',
  'ui.full_name as imported_by_name',
];

function withNames(query) {
  return query.leftJoin('users as u', 'u.id', 'f.uploaded_by').leftJoin('users as ui', 'ui.id', 'f.imported_by');
}

/**
 * Fichiers visibles par le compte : les siens et ceux qu'on lui a partagés ; tous pour l'admin
 * (supervision). `scope` : mine (les siens), shared (partagés avec lui).
 */
function visibleTo(query, { userId, isAdmin, scope }) {
  const sharedWithMe = (qb) => qb.select(db.raw('1')).from(`${SHARES} as s`).whereRaw('s.file_id = f.id').where('s.user_id', userId);
  if (scope === 'mine') return query.where('f.uploaded_by', userId);
  if (scope === 'shared') return query.whereExists(sharedWithMe);
  if (isAdmin) return query;
  return query.where((qb) => qb.where('f.uploaded_by', userId).orWhereExists(sharedWithMe));
}

/** Enregistre un fichier analysé ; renvoie ses métadonnées (sans contenu). */
async function create(data, trx = db) {
  const [row] = await trx(TABLE)
    .insert({
      ...data,
      preview: data.preview == null ? null : JSON.stringify(data.preview),
    })
    .returning(['id']);
  return findMeta(row.id, trx);
}

/** Métadonnées d'un fichier (aperçu compris), sans contrôle d'accès. null s'il n'existe pas. */
async function findMeta(id, trx = db) {
  const row = await withNames(trx(`${TABLE} as f`))
    .where('f.id', id)
    .first(...META_COLUMNS, 'f.preview');
  return row ?? null;
}

/** Fichier visible par le compte, avec son contenu si demandé. null s'il est absent ou caché. */
async function findVisible(id, viewer, { withContent = false } = {}, trx = db) {
  const columns = [...META_COLUMNS, 'f.preview', ...(withContent ? ['f.content'] : [])];
  const row = await visibleTo(withNames(trx(`${TABLE} as f`)), viewer)
    .where('f.id', id)
    .first(...columns);
  return row ?? null;
}

function applyFilters(query, { status, search }) {
  if (status) query.where('f.status', status);
  if (search) query.whereILike('f.file_name', `%${escapeLike(search)}%`);
  return query;
}

/**
 * Page de l'historique (les plus récents d'abord), chaque fichier avec la liste de ses partages.
 * @returns {{ data: object[], pagination: object }}
 */
async function list(viewer, { status, search, page = 1, limit = 10 } = {}) {
  // Le décompte n'a pas besoin des noms (jointures) ; la page, si.
  const base = () => applyFilters(visibleTo(db(`${TABLE} as f`), viewer), { status, search });
  const [{ count }, rows] = await Promise.all([
    base().count({ count: '*' }).first(),
    withNames(base())
      .select(META_COLUMNS)
      .orderBy([
        { column: 'f.created_at', order: 'desc' },
        { column: 'f.id', order: 'desc' },
      ])
      .limit(limit)
      .offset((page - 1) * limit),
  ]);
  const shares = await sharesOf(rows.map((row) => row.id));
  const total = Number(count);
  return {
    data: rows.map((row) => ({ ...row, shares: shares.get(row.id) ?? [] })),
    pagination: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) },
  };
}

/** Compteurs des cartes de l'historique, sur les fichiers visibles par le compte. */
async function stats(viewer) {
  const row = await visibleTo(db(`${TABLE} as f`), viewer).first(
    db.raw('count(*)::int AS total'),
    db.raw("count(*) FILTER (WHERE f.status = 'imported')::int AS imported"),
    db.raw("count(*) FILTER (WHERE f.status = 'analysed')::int AS analysed"),
    db.raw("count(*) FILTER (WHERE f.status = 'failed')::int AS failed")
  );
  const shared = await visibleTo(db(`${TABLE} as f`), { ...viewer, scope: 'shared' }).count({ count: '*' }).first();
  return {
    total: Number(row?.total ?? 0),
    imported: Number(row?.imported ?? 0),
    analysed: Number(row?.analysed ?? 0),
    failed: Number(row?.failed ?? 0),
    shared_with_me: Number(shared?.count ?? 0),
  };
}

/** Partages de plusieurs fichiers : Map(fileId → [{ user_id, full_name, email, shared_by, created_at }]). */
async function sharesOf(fileIds, trx = db) {
  const map = new Map();
  if (fileIds.length === 0) return map;
  const rows = await trx(`${SHARES} as s`)
    .join('users as u', 'u.id', 's.user_id')
    .whereIn('s.file_id', fileIds)
    .select('s.file_id', 's.user_id', 'u.full_name', 'u.email', 's.shared_by', 's.created_at')
    .orderBy([
      { column: 'u.full_name', order: 'asc' },
      { column: 's.user_id', order: 'asc' },
    ]);
  rows.forEach(({ file_id: fileId, ...share }) => {
    if (!map.has(fileId)) map.set(fileId, []);
    map.get(fileId).push(share);
  });
  return map;
}

/** Import confirmé : une seule fois (un second appel concurrent ne trouve plus de fichier « analysé »). */
async function markImported(id, { userId, result }, trx = db) {
  const [row] = await trx(TABLE)
    .where({ id, status: 'analysed' })
    .update({ status: 'imported', imported_by: userId, imported_at: trx.fn.now(), result: JSON.stringify(result) })
    .returning(['id']);
  return row ? findMeta(row.id, trx) : null;
}

/** Supprime le fichier (et ses partages) ; renvoie ses métadonnées, null s'il n'existait plus. */
async function remove(id, trx = db) {
  const [row] = await trx(TABLE).where({ id }).del().returning(['id', 'file_name', 'kind', 'status', 'uploaded_by', 'size_bytes']);
  return row ?? null;
}

/** Ajoute des partages (déjà présents : ignorés) ; renvoie les comptes nouvellement ajoutés. */
async function addShares(fileId, userIds, sharedBy, trx = db) {
  if (userIds.length === 0) return [];
  const rows = await trx(SHARES)
    .insert(userIds.map((userId) => ({ file_id: fileId, user_id: userId, shared_by: sharedBy })))
    .onConflict(['file_id', 'user_id'])
    .ignore()
    .returning(['user_id']);
  return rows.map((row) => row.user_id);
}

/** Retire un partage ; true s'il existait. */
async function removeShare(fileId, userId, trx = db) {
  const count = await trx(SHARES).where({ file_id: fileId, user_id: userId }).del();
  return count > 0;
}

/**
 * Comptes avec qui partager : actifs et ayant accès à l'import (administrateurs, superviseurs
 * avec import délégué), sauf `excludeId`. Recherche facultative sur le nom ou l'e-mail.
 */
async function recipients(excludeId, { search } = {}) {
  const query = db('users')
    .where('is_active', true)
    .whereNot('id', excludeId)
    .where((qb) => qb.where('role', 'admin').orWhere((sub) => sub.where('role', 'supervisor').andWhere('can_import', true)))
    .select('id', 'full_name', 'email', 'role')
    .orderBy([
      { column: 'full_name', order: 'asc' },
      { column: 'id', order: 'asc' },
    ])
    .limit(50);
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    query.where((qb) => qb.whereILike('full_name', pattern).orWhereILike('email', pattern));
  }
  return query;
}

/** Fichiers partagés avec le compte depuis le jour `since` (Douala), pour ses notifications. */
function findSharedWith(userId, since) {
  return db(`${SHARES} as s`)
    .join(`${TABLE} as f`, 'f.id', 's.file_id')
    .leftJoin('users as u', 'u.id', 's.shared_by')
    .where('s.user_id', userId)
    .whereRaw("s.created_at >= (?::date)::timestamp AT TIME ZONE 'Africa/Douala'", [since])
    .select('s.file_id', 's.created_at', 'f.file_name', 'f.kind', 'u.full_name as shared_by_name')
    .orderBy('s.created_at', 'desc')
    .limit(50);
}

module.exports = {
  create,
  findMeta,
  findVisible,
  list,
  stats,
  sharesOf,
  markImported,
  remove,
  addShares,
  removeShare,
  recipients,
  findSharedWith,
};
