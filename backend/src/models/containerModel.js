const db = require('../config/db');
const bookingModel = require('./bookingModel');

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

function applyFilters(query, { type, state, booking_id, client_id, is_processed } = {}) {
  if (type) query.where('type', type);
  if (state) query.where('state', state);
  if (booking_id) query.where('booking_id', booking_id);
  if (client_id) query.where('client_id', client_id);
  if (typeof is_processed === 'boolean') query.where('is_processed', is_processed);
  return query;
}

async function findAll(filters = {}) {
  const page = Number(filters.page) > 0 ? Number(filters.page) : 1;
  const limit = Number(filters.limit) > 0 ? Number(filters.limit) : 20;
  const offset = (page - 1) * limit;

  const countQuery = applyFilters(db(TABLE), filters).count({ count: '*' }).first();
  const dataQuery = applyFilters(db(TABLE), filters)
    .select('*')
    .orderBy('created_at', 'desc')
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

async function findById(id) {
  const container = await db(TABLE).where({ id }).first();
  if (!container) return null;

  const [booking, client, movements] = await Promise.all([
    container.booking_id ? bookingModel.findById(container.booking_id) : null,
    container.client_id ? db('clients').where({ id: container.client_id }).first() : null,
    db('container_movements').where({ container_id: id }).select('*').orderBy('movement_datetime', 'desc'),
  ]);

  return { ...container, booking, client, movements };
}

// trx : transaction de l'appelant (journal d'audit) ; par défaut, la connexion.
async function create(data, trx = db) {
  const existingNumber = await findByContainerNumber(data.container_number, null, trx);
  if (existingNumber) {
    throw conflictError(`Le numéro de conteneur "${data.container_number}" est déjà utilisé.`);
  }

  const booking = await trx('bookings').where({ id: data.booking_id }).whereNull('deleted_at').first();
  if (!booking) {
    throw notFoundError(`Le booking #${data.booking_id} n'existe pas.`);
  }

  if (data.client_id) {
    const client = await trx('clients').where({ id: data.client_id }).first();
    if (!client) {
      throw notFoundError(`Le client #${data.client_id} n'existe pas.`);
    }
  }

  const [container] = await trx(TABLE).insert(data).returning('*');
  return container;
}

async function update(id, data, trx = db) {
  if (data.container_number) {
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

  if (data.client_id) {
    const client = await trx('clients').where({ id: data.client_id }).first();
    if (!client) {
      throw notFoundError(`Le client #${data.client_id} n'existe pas.`);
    }
  }

  const [container] = await trx(TABLE).where({ id }).update(data).returning('*');
  return container || null;
}

async function remove(id, trx = db) {
  const container = await trx(TABLE).where({ id }).first();
  if (!container) return null;

  const { count } = await trx('container_movements').where({ container_id: id }).count({ count: '*' }).first();
  if (Number(count) > 0) {
    throw conflictError('Impossible de supprimer un conteneur ayant des mouvements associés.');
  }

  await trx(TABLE).where({ id }).del();
  return container;
}

// processed_at : date du traitement (import historique) ; par défaut maintenant.
// Non exposé par l'API : le schéma Joi markProcessed ne l'accepte pas.
/** Lit le conteneur en verrouillant sa ligne (SELECT … FOR UPDATE) dans la transaction. */
async function lockById(id, trx) {
  return trx(TABLE).where({ id }).forUpdate().first();
}

// trx : transaction de l'appelant (journal d'audit) ; sinon, une transaction propre.
// user_id : qui a traité le conteneur (enregistré sur le mouvement IN).
async function markAsProcessed(id, { vehicle_id, driver_id, processed_at, user_id } = {}, trx = null) {
  const alreadyProcessed = () => conflictError('Ce conteneur est déjà marqué comme traité.');

  async function run(t) {
    const container = await t(TABLE).where({ id }).first();
    if (!container) return null;
    if (container.is_processed) throw alreadyProcessed();

    const now = processed_at || t.fn.now();
    // Mise à jour conditionnelle : si une autre requête l'a traité entre-temps, aucune
    // ligne ne change et l'on refuse, sans créer un second mouvement IN.
    const [updated] = await t(TABLE)
      .where({ id, is_processed: false })
      .update({ is_processed: true, departure_datetime: now })
      .returning('*');
    if (!updated) throw alreadyProcessed();

    await t('container_movements').insert({
      container_id: id,
      movement_type: 'IN',
      movement_datetime: now,
      vehicle_id: vehicle_id || null,
      driver_id: driver_id || null,
      user_id: user_id || null,
    });

    return updated;
  }

  return trx ? run(trx) : db.transaction(run);
}

/**
 * Annule le traitement d'un conteneur : il redevient « à traiter » et son mouvement IN actif
 * est marqué annulé (qui, quand, pourquoi), jamais supprimé.
 * @returns le conteneur avec `cancelled_movement_id`, ou null s'il n'existe pas.
 */
async function cancelProcessing(id, { reason, userId }, trx = null) {
  const notProcessed = () => conflictError("Ce conteneur n'est pas marqué comme traité.");

  async function run(t) {
    const container = await t(TABLE).where({ id }).first();
    if (!container) return null;
    if (!container.is_processed) throw notProcessed();

    // Un booking supprimé n'a plus aucun conteneur à traiter (règle de suppression).
    const booking = await t('bookings').where({ id: container.booking_id }).first();
    if (booking?.deleted_at) throw conflictError('Impossible : le booking de ce conteneur a été supprimé.');

    // Conditionnelle : une annulation concurrente ne s'applique qu'une fois.
    const [updated] = await t(TABLE)
      .where({ id, is_processed: true })
      .update({ is_processed: false, departure_datetime: null })
      .returning('*');
    if (!updated) throw notProcessed();

    const [movement] = await t('container_movements')
      .where({ container_id: id, movement_type: 'IN' })
      .whereNull('cancelled_at')
      .update({ cancelled_at: t.fn.now(), cancelled_by: userId, cancel_reason: reason })
      .returning(['id']);

    return { ...updated, cancelled_movement_id: movement?.id ?? null };
  }

  return trx ? run(trx) : db.transaction(run);
}

async function getMovements(id) {
  const container = await db(TABLE).where({ id }).first();
  if (!container) return null;

  return db('container_movements').where({ container_id: id }).select('*').orderBy('movement_datetime', 'desc');
}

module.exports = {
  findAll,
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
};
