const lifecycle = require('../models/containerLifecycleModel');
const exitDocuments = require('../models/exitDocumentModel');
const vehicleModel = require('../models/vehicleModel');
const { generateVerificationCode } = require('../utils/shareToken');
const { DEFAULT_LANGUAGE, LANGUAGES } = require('../constants/languages');

// Sortie d'un conteneur : mouvement OUT, statut, mission du véhicule ET bon de sortie sont écrits dans la
// transaction de l'appelant (journal d'audit) — tout réussit ou tout échoue, et le numéro du bon n'est
// consommé que si la sortie est enregistrée.

const TIME_ZONE = 'Africa/Douala';

/** Année civile à Douala : le numéro d'un bon change au 1er janvier local, pas au 1er janvier UTC. */
function yearInDouala(date) {
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric' }).format(date));
}

const fullName = (person) => [person?.first_name, person?.last_name].filter(Boolean).join(' ') || null;

const clientCard = (client) => (client ? { id: client.id, code: client.code ?? null, name: client.name, phone: client.phone ?? null } : null);

/**
 * Ce qui est figé sur le bon à l'émission : le document reste identique même si une fiche change ensuite.
 * Les téléphones sont gardés en entier (E.164), jamais tronqués.
 */
async function buildSnapshot(trx, { container, movementId, vehicleId, driverId, actor }) {
  // Une transaction n'a qu'une connexion : les lectures se font l'une après l'autre (pas de Promise.all).
  const booking = await trx('bookings').where({ id: container.booking_id }).first();
  const shipper = container.client_id ? await trx('clients').where({ id: container.client_id }).first() : null;
  const consignee = container.consignee_client_id ? await trx('clients').where({ id: container.consignee_client_id }).first() : null;
  const vehicle = vehicleId ? await trx('vehicles').where({ id: vehicleId }).first() : null;
  const driver = driverId ? await trx('drivers').where({ id: driverId }).first() : null;
  const movement = await trx('container_movements').where({ container_id: container.id, seq: 1 }).whereNull('cancelled_at').first();

  return {
    container: {
      number: container.container_number,
      type: container.type,
      state: container.state,
      category: container.category ?? null,
      merchandise: container.merchandise ?? null,
    },
    booking: booking ? { id: booking.id, number: booking.booking_number, shipping_company: booking.shipping_company ?? null } : null,
    shipper: clientCard(shipper),
    consignee: clientCard(consignee),
    vehicle: vehicle
      ? { id: vehicle.id, plate_number: vehicle.plate_number, trailer_plate_number: vehicle.trailer_plate_number ?? null, type: vehicle.type }
      : null,
    driver: driver
      ? { id: driver.id, name: fullName(driver), phone: driver.phone ?? null, permit_number: driver.permit_number ?? null }
      : null,
    issuer: { id: actor.id, name: actor.full_name ?? actor.email ?? null },
    arrived_at: movement?.movement_datetime ?? container.arrival_datetime ?? null,
    exited_at: container.departure_datetime ?? null,
  };
}

const documentLanguage = (actor) => (LANGUAGES.includes(actor?.language) ? actor.language : DEFAULT_LANGUAGE);

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

/**
 * Affectation durable du chauffeur de la sortie à son véhicule, dans la transaction de la sortie
 * (véhicule déjà verrouillé par elle). Seulement pour un véhicule sans chauffeur : un remplaçant le
 * temps d'une mission n'est pas une affectation. Les autres refus (chauffeur inactif ou conduisant
 * un autre véhicule) viennent de vehicleModel.assignDriver et annulent toute la sortie.
 */
async function assignDriverToVehicle(trx, vehicleId, driverId) {
  const vehicle = await trx('vehicles').where({ id: vehicleId }).first(['id', 'plate_number', 'driver_id']);
  if (vehicle?.driver_id) {
    throw httpError(
      409,
      `Le véhicule ${vehicle.plate_number} a déjà un chauffeur affecté : l'affectation durable ne concerne qu'un véhicule sans chauffeur.`
    );
  }
  const assigned = await vehicleModel.assignDriver(vehicleId, driverId, trx);
  return {
    vehicle_id: assigned.id,
    plate_number: assigned.plate_number,
    driver_id: assigned.driver_id,
    driver_name: assigned.driver?.full_name ?? null,
  };
}

/**
 * Enregistre la sortie d'un conteneur et émet son bon. Un conteneur plein part plombé (numéro de
 * plomb obligatoire). `assign_driver` : le chauffeur devient celui du véhicule (sans chauffeur).
 * @returns { container, document, assignment } ou null si le conteneur n'existe pas.
 */
async function exitContainer(actor, id, input, trx, { now = new Date() } = {}) {
  const container = await lifecycle.recordOut(
    id,
    { vehicle_id: input.vehicle_id, driver_id: input.driver_id, user_id: actor.id, processed: input.processed },
    trx
  );
  if (!container) return null;
  // L'état n'est connu qu'avec la ligne verrouillée ; le refus annule la transaction (rien n'est écrit).
  if (container.state === 'PLEIN' && !input.seal_number) {
    throw httpError(400, 'Le numéro de plomb est obligatoire pour un conteneur plein.');
  }
  const assignment = input.assign_driver ? await assignDriverToVehicle(trx, input.vehicle_id, input.driver_id) : null;

  // Véhicule et chauffeur retenus : ceux de la mission créée par la sortie (le chauffeur du véhicule à défaut de choix).
  const movement = await trx('container_movements').where({ id: container.movement_id }).first(['vehicle_id', 'driver_id']);
  const snapshot = await buildSnapshot(trx, {
    container,
    movementId: container.movement_id,
    vehicleId: movement?.vehicle_id ?? input.vehicle_id,
    driverId: movement?.driver_id ?? input.driver_id ?? null,
    actor,
  });

  const document = await exitDocuments.insert(trx, {
    movement_id: container.movement_id,
    container_id: container.id,
    document_number: await exitDocuments.allocateNumber(trx, yearInDouala(now)),
    verification_code: generateVerificationCode(),
    destination_type: input.destination_type,
    destination_name: input.destination_name,
    destination_address: input.destination_address ?? null,
    reason: input.reason,
    reason_note: input.reason_note ?? null,
    vessel_name: input.vessel_name ?? null,
    voyage_number: input.voyage_number ?? null,
    seal_number: input.seal_number ?? null,
    notes: input.notes ?? null,
    processed: Boolean(input.processed),
    snapshot: JSON.stringify(snapshot),
    language: documentLanguage(actor),
    issued_by: actor.id,
  });

  return { container, document, assignment };
}

/** Annule la dernière sortie (et son bon, dans la même transaction). `onlyTreated` : annulation d'un traitement. */
async function cancelLastExit(actor, id, { reason, onlyTreated = false }, trx) {
  const cancel = onlyTreated ? lifecycle.cancelProcessing : lifecycle.cancelExit;
  const container = await cancel(id, { reason, userId: actor.id }, trx);
  if (!container) return null;
  const document = await exitDocuments.cancelByMovement(trx, container.cancelled_movement_id, { userId: actor.id, reason });
  return { ...container, cancelled_document_number: document?.document_number ?? null };
}

module.exports = {
  exitContainer,
  cancelLastExit,
  yearInDouala,
  returnContainer: (actor, id, input, trx) =>
    lifecycle.recordIn(id, { vehicle_id: input.vehicle_id ?? undefined, driver_id: input.driver_id ?? undefined, user_id: actor.id }, trx),
  markTreated: (id, trx) => lifecycle.markTreated(id, trx),
};
