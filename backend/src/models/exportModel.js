const db = require('../config/db');
const { EXPORT_EXPIRY_WARNING_DAYS } = require('../constants/exports');
const { escapeLike } = require('../utils/pagination');

const TABLE = 'user_exports';

// Colonnes d'un export hors contenu : une liste ne lit jamais les octets (jusqu'à 20 Mo chacun).
const META_COLUMNS = [
  'id',
  'module',
  'format',
  'name',
  'name_customized',
  'filters',
  'language',
  'size_bytes',
  'row_count',
  'generated_at',
  'expires_at',
  'created_at',
];

// Chaque lecture est limitée aux exports du compte et encore conservés : un fichier expiré n'est plus
// servi, même avant sa purge.
const own = (trx, userId) => trx(TABLE).where('user_id', userId).where('expires_at', '>', trx.fn.now());

/** Supprime les fichiers dont la conservation est échue (tous comptes). Renvoie leur nombre. */
function purgeExpired(trx = db) {
  return trx(TABLE).where('expires_at', '<=', trx.fn.now()).del();
}

/** Nombre d'exports conservés du compte (borne MAX_EXPORTS_PER_USER). */
async function countOwn(userId, trx = db) {
  const row = await own(trx, userId).count({ count: '*' }).first();
  return Number(row?.count ?? 0);
}

/** Enregistre un export généré ; renvoie ses métadonnées (sans contenu). */
async function create(data, trx = db) {
  const [row] = await trx(TABLE)
    .insert({ ...data, filters: JSON.stringify(data.filters ?? {}) })
    .returning(META_COLUMNS);
  return row;
}

// Tris proposés (valeur du paramètre « sort ») : tout autre texte retombe sur « les plus récents d'abord ».
// Le nom se trie sans tenir compte de la casse ; à égalité, le plus récent passe devant.
const SORTS = {
  recent: (query) => query.orderBy([{ column: 'generated_at', order: 'desc' }, { column: 'id', order: 'desc' }]),
  oldest: (query) => query.orderBy([{ column: 'generated_at', order: 'asc' }, { column: 'id', order: 'asc' }]),
  name: (query) => query.orderByRaw('lower(name) asc').orderBy('id', 'desc'),
  size: (query) => query.orderBy([{ column: 'size_bytes', order: 'desc' }, { column: 'id', order: 'desc' }]),
  expiry: (query) => query.orderBy([{ column: 'expires_at', order: 'asc' }, { column: 'id', order: 'desc' }]),
};

/**
 * Exports du compte, restreints par les filtres. `omit` retire un filtre (module ou format) : un décompte
 * par module ne tient pas compte du module choisi, sinon les autres modules afficheraient 0.
 */
// Fichier qui expire dans le délai d'alerte (paramètre : nombre de jours).
const EXPIRING_SOON = `"expires_at" < CURRENT_TIMESTAMP + (?::int * interval '1 day')`;

function filtered(userId, { module, format, search, expiring } = {}, omit) {
  const query = own(db, userId);
  if (module && omit !== 'module') query.where('module', module);
  if (format && omit !== 'format') query.where('format', format);
  // Nom recherché sans tenir compte de la casse ; % et _ cherchés tels quels.
  if (search) query.whereRaw('name ILIKE ?', [`%${escapeLike(search)}%`]);
  if (expiring) query.whereRaw(EXPIRING_SOON, [EXPORT_EXPIRY_WARNING_DAYS]);
  return query;
}

/**
 * Décomptes des vues rapides (Tous, Excel, PDF, Expire bientôt) en une requête : module et recherche
 * s'appliquent, pas le format ni « expire bientôt », pour que chaque carte garde son nombre quand une autre est choisie.
 */
async function quickViews(userId, { module, search }) {
  const row = await filtered(userId, { module, search })
    .select(
      db.raw('count(*) as views_all'),
      db.raw('count(*) filter (where "format" = ?) as views_xlsx', ['xlsx']),
      db.raw('count(*) filter (where "format" = ?) as views_pdf', ['pdf']),
      db.raw(`count(*) filter (where ${EXPIRING_SOON}) as views_expiring`, [EXPORT_EXPIRY_WARNING_DAYS])
    )
    .first();
  return {
    all: Number(row?.views_all ?? 0),
    xlsx: Number(row?.views_xlsx ?? 0),
    pdf: Number(row?.views_pdf ?? 0),
    expiring: Number(row?.views_expiring ?? 0),
  };
}

const countsBy = async (userId, filters, column) => {
  const rows = await filtered(userId, filters, column).select(column).count({ count: '*' }).groupBy(column);
  return Object.fromEntries(rows.map((row) => [row[column], Number(row.count)]));
};

/**
 * Exports conservés du compte, paginés, avec les décomptes (facettes) qui alimentent les filtres : par
 * module (hors filtre de module), par format (hors filtre de format), « expire bientôt » (les autres
 * filtres restant appliqués) et les vues rapides (voir quickViews). Tous restent limités au compte et aux fichiers encore conservés.
 * @param {{ module?: string, format?: string, search?: string, expiring?: boolean, sort?: string, page?: number, limit?: number }} filters
 */
async function findOwn(userId, filters = {}) {
  const { page = 1, limit = 10, sort = 'recent' } = filters;
  const order = SORTS[sort] ?? SORTS.recent;
  const [{ count }, data, byModule, byFormat, expiring, views] = await Promise.all([
    filtered(userId, filters).count({ count: '*' }).first(),
    order(filtered(userId, filters).select(META_COLUMNS))
      .limit(limit)
      .offset((page - 1) * limit),
    countsBy(userId, filters, 'module'),
    countsBy(userId, filters, 'format'),
    filtered(userId, { ...filters, expiring: true }).count({ count: '*' }).first(),
    quickViews(userId, filters),
  ]);
  const total = Number(count);
  return {
    data,
    pagination: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) },
    facets: { by_module: byModule, by_format: byFormat, expiring: Number(expiring?.count ?? 0), views },
  };
}

/** Un export conservé du compte, avec son contenu si demandé ; null s'il est absent, expiré ou à autrui. */
async function findOwnById(id, userId, { withContent = false, trx = db } = {}) {
  const row = await own(trx, userId)
    .where('id', id)
    .first(...META_COLUMNS, ...(withContent ? ['content'] : []));
  return row ?? null;
}

/** Modifie un export du compte (fichier régénéré ou nom) ; renvoie ses métadonnées, null s'il a disparu. */
async function update(id, userId, changes, trx = db) {
  const [row] = await own(trx, userId).where('id', id).update(changes).returning(META_COLUMNS);
  return row ?? null;
}

/** Supprime un export du compte ; renvoie ses métadonnées, null s'il n'existait pas. */
async function remove(id, userId, trx = db) {
  const [row] = await trx(TABLE).where({ id, user_id: userId }).del().returning(META_COLUMNS);
  return row ?? null;
}

/**
 * Noms affichables des filtres par identifiant (en-tête du document) : client, booking, véhicule,
 * chauffeur. Une valeur introuvable (supprimée entre-temps) reste absente : l'appelant affiche l'identifiant.
 */
async function lookupNames({ client_id: clientId, booking_id: bookingId, vehicle_id: vehicleId, driver_id: driverId } = {}) {
  const [client, booking, vehicle, driver] = await Promise.all([
    clientId ? db('clients').where('id', clientId).first('name') : null,
    bookingId ? db('bookings').where('id', bookingId).first('booking_number') : null,
    vehicleId ? db('vehicles').where('id', vehicleId).first('plate_number') : null,
    driverId ? db('drivers').where('id', driverId).first(db.raw("concat_ws(' ', first_name, last_name) AS name")) : null,
  ]);
  return {
    client_id: client?.name ?? null,
    booking_id: booking?.booking_number ?? null,
    vehicle_id: vehicle?.plate_number ?? null,
    driver_id: driver?.name ?? null,
  };
}

module.exports = { purgeExpired, countOwn, create, findOwn, findOwnById, update, remove, lookupNames };
