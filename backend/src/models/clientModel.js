const db = require('../config/db');
const auditLogModel = require('./auditLogModel');
const { CLIENT_TYPES, DEFAULT_CLIENT_TYPE } = require('../constants/clientTypes');
const { CLIENT_CODE_PREFIX, CLIENT_CODE_PATTERN, formatClientCode } = require('../utils/clientCode');
const { toE164, PHONE_EXAMPLES } = require('../utils/phone');

const TABLE = 'clients';

const PHONE_LABELS = { phone: 'Numéro de téléphone', phone_2: 'Second numéro' };

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// Téléphones stockés au format international E.164 (+237699001122) ; une
// saisie illisible est refusée (400) plutôt que tronquée. Une chaîne vide
// devient null : clients_phone_2_check refuserait phone_2 = '' avec phone = ''.
function normalizeContacts(data) {
  const result = { ...data };
  Object.entries(PHONE_LABELS).forEach(([field, label]) => {
    if (typeof result[field] !== 'string') return;
    const raw = result[field].trim();
    if (!raw) {
      result[field] = null;
      return;
    }
    const phone = toE164(raw);
    if (!phone) throw httpError(400, `${label} invalide : "${raw}". Formats acceptés : ${PHONE_EXAMPLES}.`);
    result[field] = phone;
  });
  if (typeof result.email === 'string') result.email = result.email.trim() || null;
  LEGAL_ID_FIELDS.forEach((field) => {
    if (field in result) result[field] = result[field] || null;
  });
  return result;
}

// Identité légale (déjà normalisée par la validation) : une saisie vide est enregistrée null.
const LEGAL_ID_FIELDS = ['niu', 'rccm', 'cni_number'];

async function assertNiuAvailable(niu, excludeId, trx) {
  if (!niu) return;
  const query = trx(TABLE).where({ niu });
  if (excludeId) query.whereNot({ id: excludeId });
  const other = await query.first('name');
  if (other) throw httpError(409, `Le NIU ${niu} est déjà attribué au client « ${other.name} ».`);
}

// Même règle que clients_phone_2_check, avec un message lisible. Vérifiée après
// normalisation : "699 00 11 22" et "+237699001122" sont le même numéro.
function assertPhones(phone, phone2) {
  if (phone2 == null) return;
  if (phone == null) throw httpError(400, 'Le second numéro nécessite un premier numéro.');
  if (phone2 === phone) throw httpError(400, 'Le second numéro doit être différent du premier.');
}

function normalizeName(name) {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  if (!trimmed) throw httpError(400, 'Le nom du client est obligatoire.');
  return trimmed;
}

function assertValidType(type) {
  if (type != null && !CLIENT_TYPES.includes(type)) {
    throw httpError(400, 'La catégorie doit être Intermédiaire, IMP/EXP, Hinterland ou Particulier.');
  }
}

// excludeId : le client en cours de modification ne se bloque pas lui-même.
// Le nom est comparé sans tenir compte de la casse (index unique sur lower(name),
// et l'import Excel regroupe déjà les noms de cette façon).
async function assertNameAvailable(name, excludeId, trx) {
  const query = trx(TABLE).whereRaw('lower(name) = lower(?)', [name]);
  if (excludeId) query.whereNot({ id: excludeId });
  if (await query.first()) throw httpError(409, `Le nom de client "${name}" est déjà utilisé.`);
}

async function assertCodeAvailable(code, excludeId, trx) {
  const query = trx(TABLE).where({ code });
  if (excludeId) query.whereNot({ id: excludeId });
  if (await query.first()) throw httpError(409, `Le code client "${code}" est déjà utilisé.`);
}

// % et _ sont des jokers de LIKE : « ?search=_ » renverrait tous les clients.
function escapeLike(text) {
  return text.replace(/[\\%_]/g, '\\$&');
}

async function findAll() {
  return db(TABLE).select('*');
}

async function findById(id) {
  return db(TABLE).where({ id }).first();
}

async function findByName(name) {
  return db(TABLE).where({ name }).first();
}

function applyFilters(query, { type, search } = {}) {
  if (type) query.where('type', type);
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    query.where((qb) => {
      qb.whereILike('name', pattern).orWhereILike('code', pattern);
    });
  }
  return query;
}

// Liste paginée et filtrée (GET /clients). findAll reste la liste complète
// utilisée par l'import Excel.
async function findPaginated(filters = {}) {
  const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
  const limit = Number(filters.limit) > 0 ? Number(filters.limit) : 10;
  const offset = (page - 1) * limit;

  const countQuery = applyFilters(db(TABLE), filters).count({ count: '*' }).first();
  const dataQuery = applyFilters(db(TABLE), filters).select('*').orderBy('code', 'asc').limit(limit).offset(offset);

  const [{ count }, data] = await Promise.all([countQuery, dataQuery]);
  const total = Number(count);

  return {
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
}

// Bookings supprimés (deleted_at) compris : ils référencent toujours le client.
async function countBookings(clientId, trx = db) {
  const { count } = await trx('bookings').where({ client_id: clientId }).count({ count: '*' }).first();
  return Number(count);
}

// Détail : le client et ses compteurs de bookings (la liste des bookings d'un
// client est déjà servie par GET /bookings?client_id=X, qui exclut les supprimés).
// bookings_count compte tout (c'est ce qui bloque la suppression du client) ;
// deleted_bookings_count dit combien sont supprimés, pour expliquer l'écart
// avec la liste.
async function findDetail(id) {
  const client = await findById(id);
  if (!client) return null;
  const counts = await db('bookings')
    .where({ client_id: id })
    .select(db.raw('COUNT(*) AS total'), db.raw('COUNT(*) FILTER (WHERE deleted_at IS NOT NULL) AS deleted'))
    .first();
  return { ...client, bookings_count: Number(counts.total), deleted_bookings_count: Number(counts.deleted) };
}

// Prochain code CLI000N, à partir du plus grand numéro existant (règle commune
// avec l'import : utils/clientCode). Deux créations simultanées peuvent obtenir
// le même code : la contrainte UNIQUE en base tranche (23505 → 409).
async function generateClientCode(trx = db) {
  const row = await trx(TABLE)
    .whereRaw('code ~ ?', [CLIENT_CODE_PATTERN])
    .select(db.raw(`MAX(CAST(SUBSTRING(code FROM ${CLIENT_CODE_PREFIX.length + 1}) AS BIGINT)) AS max`))
    .first();
  return formatClientCode(Number(row?.max ?? 0) + 1);
}

// trx : transaction de l'appelant (journal d'audit) ; par défaut, la connexion.
async function create(data, trx = db) {
  const name = normalizeName(data.name);
  assertValidType(data.type);
  const contacts = normalizeContacts(data);
  assertPhones(contacts.phone ?? null, contacts.phone_2 ?? null);

  await assertNameAvailable(name, null, trx);

  let code = typeof data.code === 'string' ? data.code.trim() : '';
  if (code) await assertCodeAvailable(code, null, trx);
  else code = await generateClientCode(trx);
  await assertNiuAvailable(contacts.niu, null, trx);

  const payload = { ...contacts, name, code, type: data.type ?? DEFAULT_CLIENT_TYPE };
  const [client] = await trx(TABLE).insert(payload).returning('*');
  return client;
}

// Renvoie undefined si le client n'existe pas. Ordre des contrôles : saisie (400),
// existence (404), puis unicité (409).
async function update(id, data, trx = db) {
  const payload = normalizeContacts(data);
  if ('name' in data) payload.name = normalizeName(data.name);
  if ('type' in data) assertValidType(data.type);

  const current = await trx(TABLE).where({ id }).first();
  if (!current) return undefined;

  // Les numéros non envoyés gardent leur valeur actuelle.
  if ('phone' in payload || 'phone_2' in payload) {
    assertPhones(
      'phone' in payload ? payload.phone : current.phone,
      'phone_2' in payload ? payload.phone_2 : current.phone_2
    );
  }
  if ('name' in payload) await assertNameAvailable(payload.name, id, trx);
  if (data.code) await assertCodeAvailable(data.code, id, trx);
  if ('niu' in payload) await assertNiuAvailable(payload.niu, id, trx);

  const [client] = await trx(TABLE).where({ id }).update(payload).returning('*');
  return client;
}

// Tables dont la FK vers clients est en ON DELETE RESTRICT : la base bloquerait
// la suppression avec un message générique.
// Table liée, libellé du message, colonnes qui désignent le client (un conteneur le désigne
// comme expéditeur ou comme destinataire).
const LINKED_TABLES = [
  ['bookings', 'booking(s)', ['client_id']],
  ['containers', 'conteneur(s)', ['client_id', 'consignee_client_id']],
  ['sales', 'vente(s)', ['client_id']],
  ['billing_files', 'dossier(s) de facturation', ['client_id']],
];

// Renvoie le client supprimé, ou null s'il n'existe pas. Les bookings
// supprimés (deleted_at) comptent aussi : ils référencent toujours le client.
async function remove(id, trx = db) {
  const client = await trx(TABLE).where({ id }).first();
  if (!client) return null;

  const links = [];
  for (const [table, label, [column, ...others]] of LINKED_TABLES) {
    const query = trx(table).where({ [column]: id });
    others.forEach((other) => query.orWhere({ [other]: id }));
    // Séquentiel : les requêtes partagent la transaction de l'appelant.
    // eslint-disable-next-line no-await-in-loop
    const { count } = await query.count({ count: '*' }).first();
    if (Number(count) > 0) links.push(`${Number(count)} ${label}`);
  }
  if (links.length > 0) {
    throw httpError(409, `Impossible de supprimer le client "${client.name}" : ${links.join(', ')} associé(s).`);
  }

  await trx(TABLE).where({ id }).del();
  return client;
}

/**
 * Indicateurs de la liste (cartes de filtrage) : clients par type. Le total reste celui
 * de la liste, même pour un type inconnu de l'application (hors contrainte).
 */
async function getListStats() {
  const rows = await db(TABLE).groupBy('type').select('type', db.raw('count(*)::int AS count'));

  const byType = Object.fromEntries(CLIENT_TYPES.map((type) => [type, 0]));
  let total = 0;
  rows.forEach((row) => {
    total += Number(row.count);
    if (row.type in byType) byType[row.type] = Number(row.count);
  });
  return { total, by_type: byType };
}

/**
 * Ligne telle qu'en base, relevée pour le journal d'audit (avant / après une modification, avant
 * une suppression), avec son auteur : celui de son entrée de création au journal (null pour un
 * enregistrement importé). null si absente.
 */
async function findForAudit(id, trx = db) {
  const row = await trx(TABLE).where({ id }).first();
  if (!row) return null;
  const creator = await auditLogModel.findCreator('clients', id, trx);
  return { ...row, created_by: creator?.user_id ?? null };
}

module.exports = {
  findForAudit,
  findAll,
  getListStats,
  findById,
  findByName,
  findPaginated,
  findDetail,
  countBookings,
  generateClientCode,
  create,
  update,
  remove,
};
