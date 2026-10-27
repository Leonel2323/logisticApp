const db = require('../config/db');
const { SHARE_MAX_ACTIVE } = require('../constants/exits');

// Bons de sortie des conteneurs et leurs liens de partage. Un bon est en ajout seul (trigger de la base) :
// ce modèle ne sait que l'émettre et l'annuler. Le jeton d'un lien n'est jamais lu ni écrit en clair :
// seule son empreinte SHA-256 passe ici.

const TABLE = 'exit_documents';
const COUNTERS = 'exit_document_counters';
const LINKS = 'exit_document_links';

// Colonnes d'un bon, sans le code de vérification : il n'est imprimé que dans le QR du PDF.
const DOCUMENT_COLUMNS = [
  'id',
  'movement_id',
  'container_id',
  'document_number',
  'destination_type',
  'destination_name',
  'destination_address',
  'reason',
  'reason_note',
  'vessel_name',
  'voyage_number',
  'seal_number',
  'notes',
  'processed',
  'snapshot',
  'language',
  'issued_by',
  'issued_at',
  'cancelled_at',
  'cancelled_by',
  'cancel_reason',
];
const LINK_COLUMNS = [
  'id',
  'document_id',
  'language',
  'expires_at',
  'created_by',
  'created_at',
  'revoked_at',
  'revoked_by',
  'last_accessed_at',
  'access_count',
];

const formatNumber = (year, n) => `BS-${year}-${String(n).padStart(6, '0')}`;

/**
 * Prochain numéro de l'année, sans trou : le compteur est incrémenté dans la transaction de la sortie
 * (la ligne du compteur reste verrouillée jusqu'à sa fin). Si la sortie échoue, le numéro n'est pas consommé.
 */
async function allocateNumber(trx, year) {
  const result = await trx.raw(
    `INSERT INTO ${COUNTERS} (year, last_number) VALUES (?, 1)
     ON CONFLICT (year) DO UPDATE SET last_number = ${COUNTERS}.last_number + 1
     RETURNING last_number`,
    [year]
  );
  return formatNumber(year, Number(result.rows[0].last_number));
}

/** Émet le bon. `row` contient déjà numéro, code, saisies et instantané. */
async function insert(trx, row) {
  const [document] = await trx(TABLE).insert(row).returning(DOCUMENT_COLUMNS);
  return document;
}

const findById = (id, trx = db) => trx(TABLE).where({ id }).first(DOCUMENT_COLUMNS);

/** Avec le code de vérification : pour dessiner le QR du PDF et vérifier un bon, jamais pour l'API. */
const findByIdWithCode = (id, trx = db) => trx(TABLE).where({ id }).first([...DOCUMENT_COLUMNS, 'verification_code']);

const findByNumber = (number, trx = db) =>
  trx(TABLE)
    .where({ document_number: number })
    .first([...DOCUMENT_COLUMNS, 'verification_code']);

const findByMovementId = (movementId, trx = db) => trx(TABLE).where({ movement_id: movementId }).first(DOCUMENT_COLUMNS);

/** Bons d'un conteneur, le plus récent d'abord. */
const listByContainer = (containerId, trx = db) =>
  trx(TABLE)
    .where({ container_id: containerId })
    .orderBy([
      { column: 'issued_at', order: 'desc' },
      { column: 'id', order: 'desc' },
    ])
    .select(DOCUMENT_COLUMNS);

/** Annule le bon de la sortie annulée (même transaction). Sans bon (sortie importée), ne fait rien. */
async function cancelByMovement(trx, movementId, { userId, reason }) {
  const [document] = await trx(TABLE)
    .where({ movement_id: movementId })
    .whereNull('cancelled_at')
    .update({ cancelled_at: trx.fn.now(), cancelled_by: userId, cancel_reason: reason })
    .returning(['id', 'document_number']);
  return document ?? null;
}

/** Noms de destinations déjà utilisés, pour les proposer à la saisie (le plus fréquent d'abord). */
async function suggestDestinations(term, { limit = 8 } = {}, trx = db) {
  const query = trx(TABLE)
    .select('destination_name')
    .count({ uses: '*' })
    .groupBy('destination_name')
    .orderBy([
      { column: 'uses', order: 'desc' },
      { column: 'destination_name', order: 'asc' },
    ])
    .limit(limit);
  const escaped = String(term ?? '')
    .trim()
    .replace(/[\\%_]/g, String.raw`\$&`);
  if (escaped) query.whereRaw(String.raw`destination_name ILIKE ? ESCAPE '\'`, [`%${escaped}%`]);
  const rows = await query;
  return rows.map((row) => row.destination_name);
}

// ─── Liens de partage ─────────────────────────────────────────────────────────

const activeLinks = (query, trx) => query.whereNull('revoked_at').where('expires_at', '>', trx.fn.now());

async function countActiveLinks(documentId, trx = db) {
  const row = await activeLinks(trx(LINKS).where({ document_id: documentId }), trx).count({ count: '*' }).first();
  return Number(row?.count ?? 0);
}

/** Crée le lien ; refuse au-delà de SHARE_MAX_ACTIVE liens actifs (ligne du bon verrouillée : pas de course). */
async function insertLink(trx, { documentId, tokenHash, language, expiresAt, userId }) {
  await trx(TABLE).where({ id: documentId }).forUpdate().first('id');
  if ((await countActiveLinks(documentId, trx)) >= SHARE_MAX_ACTIVE) {
    throw Object.assign(
      new Error(`Ce bon a déjà ${SHARE_MAX_ACTIVE} liens actifs : révoquez-en un avant d'en créer un autre.`),
      { status: 409 }
    );
  }
  const [link] = await trx(LINKS)
    .insert({ document_id: documentId, token_hash: tokenHash, language, expires_at: expiresAt, created_by: userId })
    .returning(LINK_COLUMNS);
  return link;
}

/** Tous les liens d'un bon (actifs, expirés, révoqués) : l'état se déduit des dates. */
const listLinks = (documentId, trx = db) =>
  trx(LINKS)
    .where({ document_id: documentId })
    .orderBy([
      { column: 'created_at', order: 'desc' },
      { column: 'id', order: 'desc' },
    ])
    .select(LINK_COLUMNS);

/** Révoque un lien du bon indiqué (un lien d'un autre bon est introuvable). Déjà révoqué : inchangé. */
async function revokeLink(trx, { documentId, linkId, userId }) {
  const link = await trx(LINKS).where({ id: linkId, document_id: documentId }).forUpdate().first(LINK_COLUMNS);
  if (!link) return null;
  if (link.revoked_at) return link;
  const [revoked] = await trx(LINKS)
    .where({ id: linkId })
    .update({ revoked_at: trx.fn.now(), revoked_by: userId })
    .returning(LINK_COLUMNS);
  return revoked;
}

/** Lien actif (ni expiré ni révoqué) d'après l'empreinte du jeton, avec son bon ; null sinon. */
async function findActiveLinkByHash(tokenHash, trx = db) {
  const link = await activeLinks(trx(LINKS).where({ token_hash: tokenHash }), trx).first(LINK_COLUMNS);
  if (!link) return null;
  const document = await findByIdWithCode(link.document_id, trx);
  return document ? { link, document } : null;
}

/** Trace un accès au lien (dernier accès, compteur). */
const recordLinkAccess = (linkId, trx = db) =>
  trx(LINKS)
    .where({ id: linkId })
    .update({ last_accessed_at: trx.fn.now(), access_count: trx.raw('access_count + 1') });

module.exports = {
  formatNumber,
  allocateNumber,
  insert,
  findById,
  findByIdWithCode,
  findByNumber,
  findByMovementId,
  listByContainer,
  cancelByMovement,
  suggestDestinations,
  countActiveLinks,
  insertLink,
  listLinks,
  revokeLink,
  findActiveLinkByHash,
  recordLinkAccess,
};
