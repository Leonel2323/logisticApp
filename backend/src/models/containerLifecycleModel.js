const db = require('../config/db');
const { LEGACY_TRAILER_TYPE, PORTEUR_TYPE, PORTEUR_CONTAINER_TYPES } = require('../constants/vehicles');
const { drivingRefusal } = require('../utils/driverEligibility');

// Cycle de vie d'un conteneur : arrivée (IN), sortie (OUT), retour, traitement. Tout passe par une
// transaction : la ligne du conteneur est verrouillée en premier (FOR UPDATE), puis le véhicule,
// dans cet ordre partout — deux opérations simultanées sur le même conteneur s'exécutent l'une
// après l'autre, jamais entrelacées. Mouvement, statut, mission, véhicule et journal d'audit
// (via la transaction de l'appelant) réussissent ou échouent ensemble.
//
// États (containers.status) :
//   en_attente  arrivé sur le parc, aucune sortie        → OUT  : en_cours ou traite
//   en_cours    au moins une sortie, pas encore traité   → IN   : reste en_cours (retour)
//                                                        → OUT  : en_cours ou traite
//                                                        → traiter (dernier mouvement = OUT)
//   traite      terminé (dernier mouvement = OUT)        → annuler le traitement : en_cours/en_attente
// Les mouvements alternent IN (séquence impaire) / OUT (paire) ; la base le garantit (contraintes
// container_movements_seq_check et uq_container_movements_active_seq).

const TABLE = 'containers';
const MOVEMENTS = 'container_movements';

// Une seule mission ouverte par véhicule (index unique partiel, migration 20261023000001).
const ONE_OPEN_MISSION = 'vehicle_missions_one_open_per_vehicle';
// Une seule étape active par rang du cycle (migration 20261026000001).
const ACTIVE_STEP = 'uq_container_movements_active_seq';

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}
const conflict = (message) => httpError(409, message);
const notFound = (entity, id) => httpError(404, `${entity} #${id} n'existe pas.`);

/** Dans la transaction de l'appelant (journal d'audit) ; sinon, dans une transaction propre. */
function inTransaction(trx, work) {
  return trx ? work(trx) : db.transaction(work);
}

/**
 * Véhicule apte à cette mission, sinon 409 avec la raison (vérifié avant toute écriture).
 * `live` : sortie du moment (le véhicule part en mission) ; une sortie historique (import) ne fait
 * qu'inscrire une mission déjà terminée.
 */
function assertVehicleFits(vehicle, container, { live }) {
  if (vehicle.type === LEGACY_TRAILER_TYPE) {
    throw conflict(
      `${vehicle.plate_number} est une remorque seule (ancien type) : choisissez le tracteur qui la tire, ou un camion porteur.`
    );
  }
  if (vehicle.type === PORTEUR_TYPE && !PORTEUR_CONTAINER_TYPES.includes(container.type)) {
    throw conflict(
      `Le camion porteur ${vehicle.plate_number} transporte des conteneurs de 20 pieds au plus : ` +
        `ce conteneur est un ${container.type}. Choisissez un tracteur + semi-remorque.`
    );
  }
  if (!live) return;
  if (vehicle.status === 'maintenance') {
    throw conflict(`Le véhicule ${vehicle.plate_number} est en maintenance : il ne peut pas partir en mission.`);
  }
  if (vehicle.status === 'en_mission') {
    throw conflict(`Le véhicule ${vehicle.plate_number} est déjà en mission : terminez-la avant de lui confier un autre conteneur.`);
  }
}

/** Lit le conteneur en verrouillant sa ligne. null s'il n'existe pas. */
function lockContainer(trx, id) {
  return trx(TABLE).where({ id }).forUpdate().first();
}

/** Rang du prochain mouvement : celui qui suit le dernier mouvement actif (une annulation libère son rang). */
async function nextSeq(trx, containerId) {
  const row = await trx(MOVEMENTS).where({ container_id: containerId }).whereNull('cancelled_at').max({ last: 'seq' }).first();
  return Number(row?.last ?? 0) + 1;
}

/** Deux requêtes qui visent le même rang du cycle : la seconde reçoit un message lisible, pas une 500. */
function translateStepConflict(err) {
  if (err?.code === '23505' && err.constraint === ACTIVE_STEP) {
    return conflict('Ce conteneur vient d\'être modifié par une autre personne : actualisez la page.');
  }
  return err;
}

async function insertMovement(trx, { containerId, type, seq, at, vehicleId = null, driverId = null, userId = null, source = 'app' }) {
  try {
    const [movement] = await trx(MOVEMENTS)
      .insert({
        container_id: containerId,
        movement_type: type,
        seq,
        movement_datetime: at,
        vehicle_id: vehicleId,
        driver_id: driverId,
        user_id: userId,
        source,
      })
      .returning(['id', 'movement_datetime']);
    return movement;
  } catch (err) {
    throw translateStepConflict(err);
  }
}

/**
 * Arrivée d'un conteneur qui vient d'être créé : mouvement IN de rang 1. Le conteneur porte déjà
 * son statut « en_attente » et son dernier mouvement « IN » (valeurs par défaut de la base).
 * À appeler dans la transaction de la création.
 */
async function recordArrival(trx, container, { userId = null, at, source = 'app' }) {
  return insertMovement(trx, { containerId: container.id, type: 'IN', seq: 1, at, userId, source });
}

/**
 * Chauffeur de la sortie : celui qui est désigné, sinon celui du véhicule. Il doit exister, ne pas
 * être supprimé et, pour une sortie saisie dans l'application, être en service (ni arrêté par un
 * responsable ni au permis échu) avec un permis qui permet de conduire ce véhicule.
 */
async function resolveDriver(trx, { driverId, vehicle, enforce }) {
  const id = driverId || vehicle?.driver_id || null;
  if (!id) {
    if (enforce) {
      throw httpError(400, "Le chauffeur est requis : ce véhicule n'a pas de chauffeur affecté, choisissez-en un.");
    }
    return null;
  }
  const driver = await trx('drivers').where({ id }).whereNull('deleted_at').first();
  if (!driver) throw notFound('Le chauffeur', id);
  const refusal = enforce && drivingRefusal(driver, { vehicleType: vehicle?.type ?? null, context: 'exit' });
  if (refusal) throw conflict(refusal);
  return driver;
}

/**
 * Sortie (OUT) d'un conteneur sur le parc. Dans l'application (source « app »), le véhicule et le
 * chauffeur sont obligatoires ; un import historique peut les omettre. Avec un véhicule, sa mission
 * commence (il passe « En mission »).
 *
 * @param {number|string} id
 * @param {Object} options
 * @param {number} [options.vehicle_id]
 * @param {number} [options.driver_id] - par défaut, le chauffeur du véhicule
 * @param {number} [options.user_id] - qui enregistre la sortie
 * @param {string|Date} [options.occurred_at] - date de la sortie (import historique) ; par défaut maintenant
 * @param {boolean} [options.processed=true] - la sortie termine le traitement (statut « traité ») ;
 *   sinon le conteneur est « en cours »
 * @param {'app'|'import'} [options.source='app']
 * @returns le conteneur à jour, ou null s'il n'existe pas.
 */
async function recordOut(id, options = {}, trx = null) {
  const { vehicle_id: vehicleId, driver_id: driverId, user_id: userId, occurred_at: occurredAt, processed = true, source = 'app' } = options;
  const enforce = source === 'app';
  const live = !occurredAt;

  return inTransaction(trx, async (t) => {
    const container = await lockContainer(t, id);
    if (!container) return null;
    if (container.status === 'traite') throw conflict('Ce conteneur est déjà marqué comme traité.');
    if (container.last_movement_type === 'OUT') {
      throw conflict('Ce conteneur est déjà sorti : enregistrez son retour avant une nouvelle sortie.');
    }

    // Références vérifiées avant d'écrire : un message précis plutôt que l'erreur de la base. Un
    // véhicule supprimé ne prend plus de mission ; sa ligne est verrouillée : deux sorties
    // simultanées ne l'envoient pas deux fois en mission.
    let vehicle = null;
    if (vehicleId) {
      vehicle = await t('vehicles').where({ id: vehicleId }).whereNull('deleted_at').forUpdate().first();
      if (!vehicle) throw notFound('Le véhicule', vehicleId);
      assertVehicleFits(vehicle, container, { live });
    } else if (enforce) {
      throw httpError(400, 'Le véhicule est requis pour une sortie.');
    }
    const driver = await resolveDriver(t, { driverId, vehicle, enforce });

    const at = occurredAt || t.fn.now();
    const movement = await insertMovement(t, {
      containerId: container.id,
      type: 'OUT',
      seq: await nextSeq(t, container.id),
      at,
      vehicleId: vehicle?.id ?? null,
      driverId: driver?.id ?? null,
      userId,
      source,
    });

    const [updated] = await t(TABLE)
      .where({ id: container.id })
      .update({
        status: processed ? 'traite' : 'en_cours',
        is_processed: processed,
        last_movement_type: 'OUT',
        departure_datetime: at,
      })
      .returning('*');

    // Mission du véhicule : ouverte (et véhicule « en mission ») pour une sortie du moment, déjà
    // terminée pour une sortie historique (import).
    if (vehicle) {
      try {
        await t('vehicle_missions').insert({
          vehicle_id: vehicle.id,
          container_id: container.id,
          movement_id: movement?.id ?? null,
          driver_id: driver?.id ?? null,
          started_at: movement?.movement_datetime ?? at,
          ended_at: live ? null : movement?.movement_datetime ?? at,
          created_by: userId || null,
        });
      } catch (err) {
        if (err?.code === '23505' && err.constraint === ONE_OPEN_MISSION) {
          throw conflict(`Le véhicule ${vehicle.plate_number} vient de partir en mission : actualisez la page, puis choisissez-en un autre.`);
        }
        throw err;
      }
      if (live) await t('vehicles').where({ id: vehicle.id }).update({ status: 'en_mission' });
    }

    return { ...updated, movement_id: movement?.id ?? null };
  });
}

/**
 * Retour sur le parc (IN) d'un conteneur sorti sans être traité. Il reste « en cours ». La mission
 * ouverte par la sortie se termine et son véhicule redevient « disponible ».
 * @returns le conteneur à jour, ou null s'il n'existe pas.
 */
async function recordIn(id, options = {}, trx = null) {
  const { vehicle_id: vehicleId, driver_id: driverId, user_id: userId, occurred_at: occurredAt, source = 'app' } = options;

  return inTransaction(trx, async (t) => {
    const container = await lockContainer(t, id);
    if (!container) return null;
    if (container.status === 'traite') {
      throw conflict('Ce conteneur est traité : annulez son traitement avant de le remettre sur le parc.');
    }
    if (container.last_movement_type !== 'OUT') throw conflict('Ce conteneur est déjà sur le parc.');

    // Véhicule et chauffeur du retour : facultatifs (le conteneur peut revenir avec un transporteur
    // extérieur), mais s'ils sont donnés ils existent.
    let vehicle = null;
    if (vehicleId) {
      vehicle = await t('vehicles').where({ id: vehicleId }).whereNull('deleted_at').first();
      if (!vehicle) throw notFound('Le véhicule', vehicleId);
    }
    if (driverId && !(await t('drivers').where({ id: driverId }).whereNull('deleted_at').first())) {
      throw notFound('Le chauffeur', driverId);
    }

    const at = occurredAt || t.fn.now();
    const movement = await insertMovement(t, {
      containerId: container.id,
      type: 'IN',
      seq: await nextSeq(t, container.id),
      at,
      vehicleId: vehicle?.id ?? null,
      driverId: driverId ?? null,
      userId,
      source,
    });
    const [updated] = await t(TABLE).where({ id: container.id }).update({ last_movement_type: 'IN' }).returning('*');

    // La mission de la sortie se termine avec le retour ; une seule mission est ouverte par véhicule.
    const [mission] = await t('vehicle_missions')
      .where({ container_id: container.id })
      .whereNull('ended_at')
      .whereNull('cancelled_at')
      .update({ ended_at: at, ended_by: userId || null })
      .returning(['vehicle_id']);
    if (mission) await t('vehicles').where({ id: mission.vehicle_id, status: 'en_mission' }).update({ status: 'disponible' });

    return { ...updated, movement_id: movement?.id ?? null };
  });
}

/**
 * Marque « traité » un conteneur déjà sorti (en cours), sans nouveau mouvement : seul un conteneur
 * dont le dernier mouvement est une sortie peut l'être.
 * @returns le conteneur à jour, ou null s'il n'existe pas.
 */
async function markTreated(id, trx = null) {
  return inTransaction(trx, async (t) => {
    const container = await lockContainer(t, id);
    if (!container) return null;
    if (container.status === 'traite') throw conflict('Ce conteneur est déjà marqué comme traité.');
    if (container.last_movement_type !== 'OUT') {
      throw conflict('Seul un conteneur sorti peut être marqué comme traité : enregistrez d\'abord sa sortie.');
    }
    const [updated] = await t(TABLE).where({ id: container.id }).update({ status: 'traite', is_processed: true }).returning('*');
    return updated;
  });
}

/**
 * Annule la dernière sortie active d'un conteneur : elle est marquée annulée (qui, quand, pourquoi),
 * jamais supprimée. Le conteneur redevient « en cours » s'il a d'autres sorties actives,
 * sinon « en attente ». La mission née de cette sortie est annulée ; si elle était en cours, le
 * véhicule redevient « disponible ».
 * @returns le conteneur avec `cancelled_movement_id` et `freed_vehicle_id`, ou null s'il n'existe pas.
 */
async function cancelLastOut(id, { reason, userId, onlyTreated }, trx = null) {
  const notProcessed = () => conflict("Ce conteneur n'est pas marqué comme traité.");
  const notOut = () => conflict("Ce conteneur n'est pas sorti : il n'y a aucune sortie à annuler.");

  return inTransaction(trx, async (t) => {
    const container = await lockContainer(t, id);
    if (!container) return null;
    if (onlyTreated) {
      if (container.status !== 'traite') throw notProcessed();
    } else if (container.status !== 'traite' && container.last_movement_type !== 'OUT') {
      // Sorti puis revenu (dernier mouvement = IN) : l'annulation d'une sortie passée n'a pas de sens ici.
      throw notOut();
    }

    // Un booking supprimé n'a plus aucun conteneur à traiter (règle de suppression).
    const booking = await t('bookings').where({ id: container.booking_id }).first();
    if (booking?.deleted_at) throw conflict('Impossible : le booking de ce conteneur a été supprimé.');

    // Seule la dernière sortie active est annulée : les précédentes (sorties suivies d'un retour) restent.
    // Le conteneur est verrouillé : aucune autre requête ne change ses mouvements entre la lecture et l'écriture.
    const last = await t(MOVEMENTS)
      .where({ container_id: container.id, movement_type: 'OUT' })
      .whereNull('cancelled_at')
      .orderBy('seq', 'desc')
      .first('id');
    if (!last) throw onlyTreated ? notProcessed() : notOut();
    const [movement] = await t(MOVEMENTS)
      .where({ id: last.id })
      .update({ cancelled_at: t.fn.now(), cancelled_by: userId, cancel_reason: reason })
      .returning(['id']);

    // Sorties restantes : elles donnent le nouveau statut et la dernière date de départ.
    const remaining = await t(MOVEMENTS)
      .where({ container_id: container.id, movement_type: 'OUT' })
      .whereNull('cancelled_at')
      .count({ count: '*' })
      .max({ last: 'movement_datetime' })
      .first();
    const stillOut = Number(remaining?.count ?? 0) > 0;

    const [updated] = await t(TABLE)
      .where({ id: container.id })
      .update({
        status: stillOut ? 'en_cours' : 'en_attente',
        is_processed: false,
        last_movement_type: 'IN',
        departure_datetime: stillOut ? remaining.last : null,
      })
      .returning('*');

    // La mission née de cette sortie est annulée ; si elle était en cours, le véhicule est libéré
    // (une seule mission à la fois : aucune autre n'est ouverte).
    let freedVehicleId = null;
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

    return { ...updated, cancelled_movement_id: movement.id, freed_vehicle_id: freedVehicleId };
  });
}

/** Annule le traitement d'un conteneur traité (sa dernière sortie est annulée). */
const cancelProcessing = (id, options, trx = null) => cancelLastOut(id, { ...options, onlyTreated: true }, trx);

/** Annule la dernière sortie d'un conteneur sorti (en cours) ou traité. */
const cancelExit = (id, options, trx = null) => cancelLastOut(id, { ...options, onlyTreated: false }, trx);

module.exports = { recordArrival, recordOut, recordIn, markTreated, cancelProcessing, cancelExit };
