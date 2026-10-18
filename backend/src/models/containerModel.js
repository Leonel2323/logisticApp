const db = require('../config/db');
const bookingModel = require('./bookingModel');
const containerMovementModel = require('./containerMovementModel');
const { normalizeContainerNumber } = require('../utils/containerNumber');
const { CONTAINER_STATES } = require('../constants/containers');
const { LEGACY_TRAILER_TYPE, PORTEUR_TYPE, PORTEUR_CONTAINER_TYPES } = require('../constants/vehicles');

// Une seule mission ouverte par véhicule (index unique partiel, migration 20261023000001).
const ONE_OPEN_MISSION = 'vehicle_missions_one_open_per_vehicle';

/**
 * Véhicule apte à cette mission, sinon 404 / 409 avec la raison (vérifié avant toute écriture).
 * `live` : traitement du moment (le véhicule part en mission) ; un traitement historique (import)
 * ne fait qu'inscrire une mission déjà terminée.
 */
function assertVehicleFits(vehicle, container, { live }) {
  if (vehicle.type === LEGACY_TRAILER_TYPE) {
    throw conflictError(
      `${vehicle.plate_number} est une remorque seule (ancien type) : choisissez le tracteur qui la tire, ou un camion porteur.`
    );
  }
  if (vehicle.type === PORTEUR_TYPE && !PORTEUR_CONTAINER_TYPES.includes(container.type)) {
    throw conflictError(
      `Le camion porteur ${vehicle.plate_number} transporte des conteneurs de 20 pieds au plus : ` +
        `ce conteneur est un ${container.type}. Choisissez un tracteur + semi-remorque.`
    );
  }
  if (!live) return;
  if (vehicle.status === 'maintenance') {
    throw conflictError(`Le véhicule ${vehicle.plate_number} est en maintenance : il ne peut pas partir en mission.`);
  }
  if (vehicle.status === 'en_mission') {
    throw conflictError(
      `Le véhicule ${vehicle.plate_number} est déjà en mission : terminez-la avant de lui confier un autre conteneur.`
    );
  }
}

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

function applyFilters(query, { type, state, category, booking_id, client_id, is_processed, search } = {}) {
  if (type) query.where('c.type', type);
  if (state) query.where('c.state', state);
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
      // Historique présent : la suppression sera refusée (l'écran le dit avant).
      db.raw('EXISTS (SELECT 1 FROM container_movements m WHERE m.container_id = c.id) AS has_movements')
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

  return { ...container, booking, client, consignee, movements };
}

// trx : transaction de l'appelant (journal d'audit) ; par défaut, la connexion.
// Le numéro est normalisé ici aussi : l'import Excel appelle le modèle sans Joi.
async function create(input, trx = db) {
  const data = { ...input, container_number: normalizeContainerNumber(input.container_number) };
  const existingNumber = await findByContainerNumber(data.container_number, null, trx);
  if (existingNumber) {
    throw conflictError(`Le numéro de conteneur "${data.container_number}" est déjà utilisé.`);
  }

  const booking = await trx('bookings').where({ id: data.booking_id }).whereNull('deleted_at').first();
  if (!booking) {
    throw notFoundError(`Le booking #${data.booking_id} n'existe pas.`);
  }

  await assertClientsExist(data, trx);

  const [container] = await trx(TABLE).insert(data).returning('*');
  return container;
}

async function update(id, input, trx = db) {
  const data = { ...input };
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

async function remove(id, trx = db) {
  const container = await trx(TABLE).where({ id }).first();
  if (!container) return null;

  const { count } = await trx('container_movements').where({ container_id: id }).count({ count: '*' }).first();
  if (Number(count) > 0) {
    throw conflictError('Impossible de supprimer un conteneur ayant des mouvements associés.');
  }

  // Vérifié avant la base (FK sales.container_id) pour un message précis.
  const { count: sales } = await trx('sales').where({ container_id: id }).count({ count: '*' }).first();
  if (Number(sales) > 0) {
    throw conflictError('Impossible de supprimer un conteneur lié à une vente.');
  }

  await trx(TABLE).where({ id }).del();
  return container;
}

/** Lit le conteneur en verrouillant sa ligne (SELECT … FOR UPDATE) dans la transaction. */
async function lockById(id, trx) {
  return trx(TABLE).where({ id }).forUpdate().first();
}

// trx : transaction de l'appelant (journal d'audit) ; sinon, une transaction propre.
// user_id : qui a traité le conteneur (enregistré sur le mouvement IN).
// processed_at : date du traitement (import historique) ; par défaut maintenant.
// Non exposé par l'API : le schéma Joi markProcessed ne l'accepte pas.
async function markAsProcessed(id, { vehicle_id, driver_id, processed_at, user_id } = {}, trx = null) {
  const alreadyProcessed = () => conflictError('Ce conteneur est déjà marqué comme traité.');

  async function run(t) {
    const container = await t(TABLE).where({ id }).first();
    if (!container) return null;
    if (container.is_processed) throw alreadyProcessed();

    // FK vérifiées avant d'écrire : un message précis plutôt que l'erreur de la base.
    // Un véhicule supprimé (deleted_at) ne prend plus de mission ; sa ligne est verrouillée :
    // deux traitements simultanés ne l'envoient pas deux fois en mission.
    const live = !processed_at;
    let vehicle = null;
    if (vehicle_id) {
      vehicle = await t('vehicles').where({ id: vehicle_id }).whereNull('deleted_at').forUpdate().first();
      if (!vehicle) throw notFound('Le véhicule', vehicle_id);
      assertVehicleFits(vehicle, container, { live });
    }
    if (driver_id && !(await t('drivers').where({ id: driver_id }).first())) throw notFound('Le chauffeur', driver_id);
    // Sans chauffeur désigné, celui du véhicule conduit la mission.
    const missionDriverId = driver_id || vehicle?.driver_id || null;

    const now = processed_at || t.fn.now();
    // Mise à jour conditionnelle : si une autre requête l'a traité entre-temps, aucune
    // ligne ne change et l'on refuse, sans créer un second mouvement IN.
    const [updated] = await t(TABLE)
      .where({ id, is_processed: false })
      .update({ is_processed: true, departure_datetime: now })
      .returning('*');
    if (!updated) throw alreadyProcessed();

    const [movement] = await t('container_movements')
      .insert({
        container_id: id,
        movement_type: 'IN',
        movement_datetime: now,
        vehicle_id: vehicle_id || null,
        driver_id: missionDriverId,
        user_id: user_id || null,
      })
      .returning(['id', 'movement_datetime']);

    // Mission du véhicule : ouverte (et véhicule « en mission ») pour un traitement du moment,
    // déjà terminée pour un traitement historique (import).
    if (vehicle) {
      try {
        await t('vehicle_missions').insert({
          vehicle_id: vehicle.id,
          container_id: id,
          movement_id: movement?.id ?? null,
          driver_id: missionDriverId,
          started_at: movement?.movement_datetime ?? now,
          ended_at: live ? null : movement?.movement_datetime ?? now,
          created_by: user_id || null,
        });
      } catch (err) {
        if (err?.code === '23505' && err.constraint === ONE_OPEN_MISSION) {
          throw conflictError(`Le véhicule ${vehicle.plate_number} vient de partir en mission : actualisez la page, puis choisissez-en un autre.`);
        }
        throw err;
      }
      if (live) await t('vehicles').where({ id: vehicle.id }).update({ status: 'en_mission' });
    }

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

    // La mission née de ce traitement est annulée ; si elle était en cours, le véhicule redevient
    // « disponible » (une seule mission à la fois : aucune autre n'est ouverte).
    let freedVehicleId = null;
    if (movement) {
      const [mission] = await t('vehicle_missions')
        .where({ movement_id: movement.id })
        .whereNull('cancelled_at')
        .update({ cancelled_at: t.fn.now() })
        .returning(['vehicle_id', 'ended_at']);
      if (mission && !mission.ended_at) {
        const [freed] = await t('vehicles')
          .where({ id: mission.vehicle_id, status: 'en_mission' })
          .update({ status: 'disponible' })
          .returning(['id']);
        freedVehicleId = freed?.id ?? null;
      }
    }

    return { ...updated, cancelled_movement_id: movement?.id ?? null, freed_vehicle_id: freedVehicleId };
  }

  return trx ? run(trx) : db.transaction(run);
}

async function getMovements(id) {
  const container = await db(TABLE).where({ id }).first();
  if (!container) return null;

  return containerMovementModel.findByContainerId(id);
}

/**
 * Indicateurs de la liste (cartes de filtrage) : conteneurs par état (Plein / Vide) et ceux
 * qui restent à traiter. Même périmètre que la liste, en une requête.
 */
async function getListStats() {
  const rows = await db(TABLE)
    .groupBy('state')
    .select('state', db.raw('count(*)::int AS count'), db.raw('count(*) FILTER (WHERE NOT is_processed)::int AS pending'));

  const byState = Object.fromEntries(CONTAINER_STATES.map((state) => [state, 0]));
  let total = 0;
  let pending = 0;
  rows.forEach((row) => {
    total += Number(row.count);
    pending += Number(row.pending);
    if (row.state in byState) byState[row.state] = Number(row.count);
  });
  return { total, by_state: byState, pending };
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
};
