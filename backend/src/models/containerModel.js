const db = require('../config/db');
const bookingModel = require('./bookingModel');
const containerMovementModel = require('./containerMovementModel');
const exitDocumentModel = require('./exitDocumentModel');
const lifecycle = require('./containerLifecycleModel');
const { normalizeContainerNumber } = require('../utils/containerNumber');
const { computeDwell } = require('../utils/dwellTime');
const { CONTAINER_STATES, CONTAINER_STATUSES, MOVEMENT_TYPES } = require('../constants/containers');

const TABLE = 'containers';

function conflictError(message) {
  const err = new Error(message);
  err.status = 409;
  return err;
}

function notFoundError(message) {
  const err = new Error(message);
  err.status = 404;
  return err;
}

function notFound(entity, id) {
  return notFoundError(`${entity} #${id} n'existe pas.`);
}

// % et _ sont des jokers de LIKE : « ?search=_ » renverrait tous les conteneurs.
function escapeLike(text) {
  return text.replace(/[\\%_]/g, '\\$&');
}

// Liste : le conteneur (c), son booking (b), son expéditeur propre (cl), celui du booking (bcl)
// et son destinataire (dcl). Jointures 1-1 : le décompte reste celui des conteneurs.
function listQuery() {
  return db(`${TABLE} as c`)
    .leftJoin('bookings as b', 'b.id', 'c.booking_id')
    .leftJoin('clients as cl', 'cl.id', 'c.client_id')
    .leftJoin('clients as bcl', 'bcl.id', 'b.client_id')
    .leftJoin('clients as dcl', 'dcl.id', 'c.consignee_client_id');
}

// Client expéditeur ou destinataire : vérifié avant la base, pour un 404 précis plutôt qu'une
// violation de clé étrangère.
const CLIENT_ROLES = [
  ['client_id', (id) => `Le client #${id} n'existe pas.`],
  ['consignee_client_id', (id) => `Le client destinataire #${id} n'existe pas.`],
];

async function assertClientsExist(data, trx) {
  for (const [field, message] of CLIENT_ROLES) {
    if (!data[field]) continue;
    // eslint-disable-next-line no-await-in-loop
    const client = await trx('clients').where({ id: data[field] }).first();
    if (!client) throw notFoundError(message(data[field]));
  }
}

function applyFilters(query, { type, state, status, movement, category, booking_id, client_id, is_processed, search } = {}) {
  if (type) query.where('c.type', type);
  if (status) query.where('c.status', status);
  if (state) query.where('c.state', state);
  // Dernier mouvement : IN = sur le parc, OUT = sorti (traité ou non).
  if (movement) query.where('c.last_movement_type', movement);
  if (category) query.where('c.category', category);
  if (booking_id) query.where('c.booking_id', booking_id);
  // Client effectif : celui du conteneur s'il en a un, sinon celui de son booking
  // (le formulaire ne demande un client que s'il diffère de celui du booking).
  if (client_id) query.whereRaw('COALESCE(c.client_id, b.client_id) = ?', [client_id]);
  if (typeof is_processed === 'boolean') query.where('c.is_processed', is_processed);
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    query.where((qb) => {
      qb.whereILike('c.container_number', pattern)
        .orWhereILike('c.merchandise', pattern)
        .orWhereILike('b.booking_number', pattern);
    });
  }
  return query;
}

async function findAll(filters = {}) {
  const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
  const limit = Number(filters.limit) > 0 ? Number(filters.limit) : 10;
  const offset = (page - 1) * limit;

  const countQuery = applyFilters(listQuery(), filters).count({ count: '*' }).first();
  // Départage par id : des conteneurs importés ensemble partagent created_at,
  // et une page ne doit jamais répéter ni sauter une ligne.
  const dataQuery = applyFilters(listQuery(), filters)
    .select(
      'c.*',
      'b.booking_number',
      'b.deleted_at as booking_deleted_at',
      'cl.name as client_name',
      'cl.code as client_code',
      'b.client_id as booking_client_id',
      'bcl.name as booking_client_name',
      'dcl.name as consignee_name',
      'dcl.code as consignee_code',
      // Historique au-delà de l'arrivée (une sortie, même annulée) : la suppression sera refusée
      // (l'écran le dit avant). La seule arrivée, créée avec le conteneur, ne compte pas.
      db.raw('EXISTS (SELECT 1 FROM container_movements m WHERE m.container_id = c.id AND m.seq > 1) AS has_movements'),
      // Date du dernier mouvement actif : celle qu'affiche la colonne « Mouvement ».
      db.raw(
        '(SELECT max(m.movement_datetime) FROM container_movements m WHERE m.container_id = c.id AND m.cancelled_at IS NULL) AS last_movement_at'
      )
    )
    .orderByRaw('c.created_at DESC NULLS LAST, c.id DESC')
    .limit(limit)
    .offset(offset);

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

async function findByContainerNumber(container_number, excludeId = null, trx = db) {
  const query = trx(TABLE).where({ container_number });
  if (excludeId) query.whereNot({ id: excludeId });
  return query.first();
}

// Recherche groupée (import Excel) : une requête au lieu d'une par conteneur.
async function findByContainerNumbers(numbers) {
  if (numbers.length === 0) return [];
  return db(TABLE).whereIn('container_number', numbers).select('*');
}

// Booking actif, avec son statut et son client. Un booking supprimé reste nommé
// (deleted_at renseigné) pour que la fiche du conteneur l'affiche comme tel.
async function findBookingSummary(bookingId) {
  if (!bookingId) return null;
  const active = await bookingModel.findOne(bookingId);
  if (active) return active;
  const deleted = await db('bookings')
    .where({ id: bookingId })
    .select('id', 'booking_number', 'shipping_company', 'deleted_at')
    .first();
  return deleted ?? null;
}

async function findById(id) {
  const container = await db(TABLE).where({ id }).first();
  if (!container) return null;

  const [booking, client, consignee, movements] = await Promise.all([
    findBookingSummary(container.booking_id),
    container.client_id ? db('clients').where({ id: container.client_id }).first() : null,
    container.consignee_client_id ? db('clients').where({ id: container.consignee_client_id }).first() : null,
    containerMovementModel.findByContainerId(id),
  ]);

  // Temps de séjour (premier IN → dernier OUT), calculé à la lecture : jamais stocké, donc jamais périmé.
  const dwell = computeDwell(movements, { processed: Boolean(container.is_processed) });
  return { ...container, booking, client, consignee, movements, dwell };
}

// Champs du cycle de vie : écrits par containerLifecycleModel seulement, jamais par une saisie.
const LIFECYCLE_FIELDS = ['status', 'is_processed', 'last_movement_type', 'departure_datetime'];

function withoutLifecycleFields(input) {
  const data = { ...input };
  LIFECYCLE_FIELDS.forEach((field) => delete data[field]);
  return data;
}

// trx : transaction de l'appelant (journal d'audit) ; sans elle, une transaction propre : le conteneur
// et son mouvement IN d'arrivée sont écrits ensemble ou pas du tout.
// Le numéro est normalisé ici aussi : l'import Excel appelle le modèle sans Joi.
// Un conteneur naît toujours « en attente », arrivé à l'instant donné (par défaut maintenant).
// source : « app » (saisie) ou « import » (fichier).
async function create(input, trx = db, { source = 'app' } = {}) {
  if (trx === db) return db.transaction((t) => create(input, t, { source }));

  const data = { ...withoutLifecycleFields(input), container_number: normalizeContainerNumber(input.container_number) };
  const existingNumber = await findByContainerNumber(data.container_number, null, trx);
  if (existingNumber) {
    throw conflictError(`Le numéro de conteneur "${data.container_number}" est déjà utilisé.`);
  }

  const booking = await trx('bookings').where({ id: data.booking_id }).whereNull('deleted_at').first();
  if (!booking) {
    throw notFoundError(`Le booking #${data.booking_id} n'existe pas.`);
  }

  await assertClientsExist(data, trx);

  const arrival = data.arrival_datetime ?? new Date();
  const [container] = await trx(TABLE)
    .insert({ ...data, arrival_datetime: arrival })
    .returning('*');
  await lifecycle.recordArrival(trx, container, { userId: data.created_by ?? null, at: arrival, source });
  return container;
}

async function update(id, input, trx = db) {
  const data = withoutLifecycleFields(input);
  if (data.container_number) {
    data.container_number = normalizeContainerNumber(data.container_number);
    const existingNumber = await findByContainerNumber(data.container_number, id, trx);
    if (existingNumber) {
      throw conflictError(`Le numéro de conteneur "${data.container_number}" est déjà utilisé.`);
    }
  }

  if (data.booking_id) {
    const booking = await trx('bookings').where({ id: data.booking_id }).whereNull('deleted_at').first();
    if (!booking) {
      throw notFoundError(`Le booking #${data.booking_id} n'existe pas.`);
    }
  }

  await assertClientsExist(data, trx);

  const [container] = await trx(TABLE).where({ id }).update(data).returning('*');
  return container || null;
}

// Suppression : seulement un conteneur dont l'historique se réduit à son arrivée (créé par erreur,
// jamais sorti). Dès qu'il y a eu une sortie, même annulée, l'historique est conservé (409). L'arrivée
// part avec le conteneur : l'historique est en ajout seul, la protection est donc levée pour cette
// transaction seulement (comme la migration du cycle de vie), après verrouillage du conteneur.
async function remove(id, trx = db) {
  if (trx === db) return db.transaction((t) => remove(id, t));

  const container = await trx(TABLE).where({ id }).forUpdate().first();
  if (!container) return null;

  const { count } = await trx('container_movements').where({ container_id: id }).where('seq', '>', 1).count({ count: '*' }).first();
  if (Number(count) > 0) {
    throw conflictError('Impossible de supprimer un conteneur ayant des mouvements associés.');
  }

  // Vérifié avant la base (FK sales.container_id) pour un message précis.
  const { count: sales } = await trx('sales').where({ container_id: id }).count({ count: '*' }).first();
  if (Number(sales) > 0) {
    throw conflictError('Impossible de supprimer un conteneur lié à une vente.');
  }

  // Un dossier de facturation, même annulé, garde la liste de ses conteneurs (FK billing_file_containers).
  const { count: files } = await trx('billing_file_containers').where({ container_id: id }).count({ count: '*' }).first();
  if (Number(files) > 0) {
    throw conflictError('Impossible de supprimer un conteneur rattaché à un dossier de facturation.');
  }

  await trx.raw("SELECT set_config('sobro.allow_history_reset', 'on', true)");
  await trx('container_movements').where({ container_id: id }).del();
  await trx(TABLE).where({ id }).del();
  return container;
}

/** Lit le conteneur en verrouillant sa ligne (SELECT … FOR UPDATE) dans la transaction. */
async function lockById(id, trx) {
  return trx(TABLE).where({ id }).forUpdate().first();
}

/**
 * « Marquer traité » : la sortie (OUT) du conteneur, qui termine son traitement. Dans l'application
 * le véhicule et le chauffeur sont obligatoires ; un import historique (processed_at, source
 * « import ») peut les omettre. Voir containerLifecycleModel.recordOut.
 * Non exposé par l'API : le schéma Joi markProcessed n'accepte ni processed_at ni source.
 * @returns le conteneur à jour, ou null s'il n'existe pas.
 */
async function markAsProcessed(id, { vehicle_id, driver_id, processed_at, user_id, source } = {}, trx = null) {
  return lifecycle.recordOut(
    id,
    {
      vehicle_id,
      driver_id,
      user_id,
      occurred_at: processed_at,
      processed: true,
      source: source ?? (processed_at ? 'import' : 'app'),
    },
    trx
  );
}

/** Annule le traitement : la dernière sortie est marquée annulée, jamais supprimée. Voir containerLifecycleModel. */
async function cancelProcessing(id, { reason, userId }, trx = null) {
  return lifecycle.cancelProcessing(id, { reason, userId }, trx);
}

/** Bons de sortie du conteneur, le plus récent d'abord ; null s'il n'existe pas. */
async function listExitDocuments(id) {
  const container = await db(TABLE).where({ id }).first('id');
  if (!container) return null;
  return exitDocumentModel.listByContainer(id);
}

async function getMovements(id) {
  const container = await db(TABLE).where({ id }).first();
  if (!container) return null;

  return containerMovementModel.findByContainerId(id);
}

/**
 * Indicateurs de la liste (cartes de filtrage) : conteneurs par état (Plein / Vide), par statut
 * (en attente / en cours / traité), par dernier mouvement (IN sur le parc / OUT sorti) et ceux qui
 * restent à traiter. Même périmètre que la liste, en une requête.
 */
async function getListStats() {
  const rows = await db(TABLE)
    .groupBy('state')
    .select(
      'state',
      db.raw('count(*)::int AS count'),
      db.raw('count(*) FILTER (WHERE NOT is_processed)::int AS pending'),
      ...CONTAINER_STATUSES.map((status) => db.raw(`count(*) FILTER (WHERE status = '${status}')::int AS ${status}`)),
      ...MOVEMENT_TYPES.map((type) => db.raw(`count(*) FILTER (WHERE last_movement_type = '${type}')::int AS movement_${type.toLowerCase()}`))
    );

  const byState = Object.fromEntries(CONTAINER_STATES.map((state) => [state, 0]));
  const byStatus = Object.fromEntries(CONTAINER_STATUSES.map((status) => [status, 0]));
  const byMovement = Object.fromEntries(MOVEMENT_TYPES.map((type) => [type, 0]));
  let total = 0;
  let pending = 0;
  rows.forEach((row) => {
    total += Number(row.count);
    pending += Number(row.pending);
    if (row.state in byState) byState[row.state] = Number(row.count);
    CONTAINER_STATUSES.forEach((status) => {
      byStatus[status] += Number(row[status] ?? 0);
    });
    MOVEMENT_TYPES.forEach((type) => {
      byMovement[type] += Number(row[`movement_${type.toLowerCase()}`] ?? 0);
    });
  });
  return { total, by_state: byState, by_status: byStatus, by_movement: byMovement, pending };
}

/**
 * Ligne telle qu'en base, avec son auteur (`created_by`), relevée pour le journal d'audit
 * (avant / après une modification, avant une suppression). null si absente.
 */
async function findForAudit(id, trx = db) {
  return (await trx(TABLE).where({ id }).first()) ?? null;
}

module.exports = {
  findForAudit,
  findAll,
  getListStats,
  findById,
  findByContainerNumber,
  findByContainerNumbers,
  create,
  update,
  remove,
  markAsProcessed,
  cancelProcessing,
  lockById,
  getMovements,
  listExitDocuments,
};
