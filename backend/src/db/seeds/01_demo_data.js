const { generateDemoData, demoKeys } = require('../demo/generateDemoData');

// Jeu de démonstration (src/db/demo) : clients, flotte, bookings, conteneurs et tout leur historique,
// cohérents avec les règles de l'application. Relancé, le seed remplace ses propres lignes et ne
// touche jamais au reste de la base (import Excel réel, saisies) : il reconnaît les siennes par le
// nom des clients du catalogue, le permis des chauffeurs et l'immatriculation des véhicules.

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@sobro.cm';
const CHUNK = 300;

const ids = (rows) => rows.map((row) => row.id).sort((a, b) => a - b);

/**
 * Lignes du jeu de démonstration présentes en base (identifiants à supprimer). Un véhicule ou un
 * chauffeur de démonstration utilisé par une mission réelle est gardé ; un conteneur réel dont le
 * destinataire (ou l'expéditeur) est un client de démonstration en est détaché.
 */
function planOwnership(existing, keys) {
  const names = new Set(keys.clients.map((client) => client.name.toLowerCase()));
  const clients = existing.clients.filter((client) => names.has(client.name.toLowerCase()));
  const clientIds = new Set(clients.map((client) => client.id));
  const bookings = existing.bookings.filter((booking) => clientIds.has(booking.client_id));
  const bookingIds = new Set(bookings.map((booking) => booking.id));
  const containers = existing.containers.filter((container) => bookingIds.has(container.booking_id));
  const containerIds = new Set(containers.map((container) => container.id));
  const foreign = existing.containers.filter((container) => !containerIds.has(container.id));

  const foreignMissions = existing.missions.filter((mission) => !containerIds.has(mission.container_id));
  const pinnedVehicles = new Set(foreignMissions.map((mission) => mission.vehicle_id));
  const pinnedDrivers = new Set(foreignMissions.map((mission) => mission.driver_id).filter(Boolean));
  const plates = new Set(keys.vehicles);
  const permits = new Set(keys.drivers);

  return {
    clients: ids(clients),
    bookings: ids(bookings),
    containers: ids(containers),
    vehicles: ids(existing.vehicles.filter((v) => plates.has(v.plate_number) && !pinnedVehicles.has(v.id))),
    drivers: ids(existing.drivers.filter((d) => permits.has(d.permit_number) && !pinnedDrivers.has(d.id))),
    detachConsignee: ids(foreign.filter((container) => clientIds.has(container.consignee_client_id))),
    detachShipper: ids(foreign.filter((container) => clientIds.has(container.client_id))),
  };
}

exports.seed = async function seed(knex) {
  await knex.transaction(async (trx) => {
    // L'historique (mouvements, bons) est en ajout seul : la remise à zéro du jeu de démonstration
    // le déclare, pour cette transaction seulement.
    await trx.raw("SELECT set_config('sobro.allow_history_reset', 'on', true)");
    const actor = await findActor(trx);
    const plan = planOwnership(await loadExisting(trx), demoKeys({}));
    await removeOwned(trx, plan);
    const data = generateDemoData({ now: new Date(), actor, reserved: await reservedKeys(trx) });
    await insertDemo(trx, data);
  });
};

async function loadExisting(trx) {
  const [clients, bookings, containers, drivers, vehicles, missions] = [
    await trx('clients').select('id', 'code', 'name'),
    await trx('bookings').select('id', 'booking_number', 'client_id'),
    await trx('containers').select('id', 'booking_id', 'client_id', 'consignee_client_id'),
    await trx('drivers').select('id', 'permit_number'),
    await trx('vehicles').select('id', 'plate_number'),
    await trx('vehicle_missions').select('container_id', 'vehicle_id', 'driver_id'),
  ];
  return { clients, bookings, containers, drivers, vehicles, missions };
}

async function removeOwned(trx, plan) {
  const containers = plan.containers;
  if (containers.length) {
    const documents = trx('exit_documents').whereIn('container_id', containers).select('id');
    await trx('exit_document_links').whereIn('document_id', documents).del();
    await trx('exit_documents').whereIn('container_id', containers).del();
    await trx('vehicle_missions').whereIn('container_id', containers).del();
    await trx('container_movements').whereIn('container_id', containers).del();
  }
  if (plan.detachConsignee.length) await trx('containers').whereIn('id', plan.detachConsignee).update({ consignee_client_id: null });
  if (plan.detachShipper.length) await trx('containers').whereIn('id', plan.detachShipper).update({ client_id: null });
  if (containers.length) await trx('containers').whereIn('id', containers).del();
  if (plan.bookings.length) await trx('bookings').whereIn('id', plan.bookings).del();
  if (plan.vehicles.length) {
    await trx('fuel_transactions').whereIn('vehicle_id', plan.vehicles).del();
    await trx('vehicle_missions').whereIn('vehicle_id', plan.vehicles).del();
    await trx('vehicles').whereIn('id', plan.vehicles).del();
  }
  if (plan.drivers.length) await trx('drivers').whereIn('id', plan.drivers).del();
  if (plan.clients.length) await trx('clients').whereIn('id', plan.clients).del();
}

/** Clés déjà prises par le reste de la base : le jeu ne les réutilise jamais. */
async function reservedKeys(trx) {
  const [clients, vehicles, bookings, containers, drivers] = [
    await trx('clients').select('code', 'name'),
    await trx('vehicles').select('plate_number', 'trailer_plate_number'),
    await trx('bookings').select('booking_number'),
    await trx('containers').select('container_number'),
    await trx('drivers').whereNotNull('permit_number').select('permit_number'),
  ];
  return {
    clientCodes: clients.map((c) => c.code),
    clientNames: clients.map((c) => c.name),
    plates: vehicles.flatMap((v) => [v.plate_number, v.trailer_plate_number].filter(Boolean)),
    bookingNumbers: bookings.map((b) => b.booking_number),
    containerNumbers: containers.map((c) => c.container_number),
    permitNumbers: drivers.map((d) => d.permit_number),
  };
}

async function findActor(trx) {
  const actor =
    (await trx('users').where({ email: ADMIN_EMAIL, is_active: true }).first('id', 'full_name', 'email', 'language')) ??
    (await trx('users').where({ role: 'admin', is_active: true }).orderBy('id').first('id', 'full_name', 'email', 'language'));
  if (!actor) throw new Error('Aucun administrateur actif : lancez d’abord le seed 00_users.');
  return { ...actor, full_name: actor.full_name ?? actor.email };
}

/** Insère par lots ; `key` relie chaque ligne insérée à sa référence du jeu. */
async function insert(trx, table, rows, { key, returning } = {}) {
  const map = new Map();
  if (!rows.length) return map;
  const strip = rows.map(({ ref: _ref, ...row }) => row);
  const inserted = returning ? await trx.batchInsert(table, strip, CHUNK).returning(returning) : await trx.batchInsert(table, strip, CHUNK);
  if (key) inserted.forEach((row) => map.set(key(row), row.id));
  return map;
}

const at = (value) => new Date(value).toISOString();

async function insertDemo(trx, data) {
  const ref = (map, name) => (value) => {
    if (value === null || value === undefined) return null;
    const id = map.get(value);
    if (id === undefined) throw new Error(`Référence ${name} introuvable : ${value}`);
    return id;
  };

  const clientIds = await insert(
    trx,
    'clients',
    data.clients.map((c) => ({ ...c, updated_at: c.created_at })),
    { key: (row) => `client:${row.code}`, returning: ['id', 'code'] }
  );
  const client = ref(clientIds, 'client');

  const driverIds = await insert(
    trx,
    'drivers',
    data.drivers.map((d) => ({ ...d, updated_at: d.status_changed_at ?? d.created_at })),
    { key: (row) => `driver:${row.permit_number}`, returning: ['id', 'permit_number'] }
  );
  const driver = ref(driverIds, 'chauffeur');

  const vehicleIds = await insert(
    trx,
    'vehicles',
    // updated_at vient du jeu : début de la maintenance (lu par le tableau de bord), sinon dernier événement.
    data.vehicles.map(({ driver_ref: driverRef, maintenance_since: _since, ...v }) => ({ ...v, driver_id: driver(driverRef) })),
    { key: (row) => `vehicle:${row.plate_number}`, returning: ['id', 'plate_number'] }
  );
  const vehicle = ref(vehicleIds, 'véhicule');

  const bookingIds = await insert(
    trx,
    'bookings',
    data.bookings.map(({ client_ref: clientRef, ...b }) => ({ ...b, client_id: client(clientRef), updated_at: b.created_at })),
    { key: (row) => `booking:${row.booking_number}`, returning: ['id', 'booking_number'] }
  );
  const booking = ref(bookingIds, 'booking');

  const containerIds = await insert(
    trx,
    'containers',
    data.containers.map(({ booking_ref: bookingRef, client_ref: clientRef, consignee_ref: consigneeRef, ...c }) => ({
      ...c,
      booking_id: booking(bookingRef),
      client_id: client(clientRef),
      consignee_client_id: client(consigneeRef),
      updated_at: c.departure_datetime ?? c.arrival_datetime,
    })),
    { key: (row) => `container:${row.container_number}`, returning: ['id', 'container_number'] }
  );
  const container = ref(containerIds, 'conteneur');

  // Un mouvement se reconnaît à son conteneur, son rang, son sens et son heure.
  const movementKey = (containerId, row) => `${containerId}|${row.seq}|${row.movement_type}|${at(row.movement_datetime)}`;
  const inserted = await insert(
    trx,
    'container_movements',
    data.movements.map(({ container_ref: containerRef, vehicle_ref: vehicleRef, driver_ref: driverRef, ...m }) => ({
      ...m,
      container_id: container(containerRef),
      vehicle_id: vehicle(vehicleRef),
      driver_id: driver(driverRef),
    })),
    { key: (row) => movementKey(row.container_id, row), returning: ['id', 'container_id', 'seq', 'movement_type', 'movement_datetime'] }
  );
  const movementIds = new Map(data.movements.map((m) => [m.ref, inserted.get(movementKey(container(m.container_ref), m))]));
  const movement = ref(movementIds, 'mouvement');

  await insert(
    trx,
    'vehicle_missions',
    data.missions.map(({ vehicle_ref: vehicleRef, container_ref: containerRef, movement_ref: movementRef, driver_ref: driverRef, ...m }) => ({
      ...m,
      vehicle_id: vehicle(vehicleRef),
      container_id: container(containerRef),
      movement_id: movement(movementRef),
      driver_id: driver(driverRef),
    }))
  );

  // Bons : numérotés après les bons déjà émis (réels) de la même année.
  const existingNumbers = await trx('exit_documents').select('document_number');
  const shift = new Map();
  existingNumbers.forEach(({ document_number: number }) => {
    const [, year, n] = number.split('-');
    shift.set(Number(year), Math.max(shift.get(Number(year)) ?? 0, Number(n)));
  });
  const renumber = (number) => {
    const [, year, n] = number.split('-');
    return `BS-${year}-${String(Number(n) + (shift.get(Number(year)) ?? 0)).padStart(6, '0')}`;
  };
  const card = (value) => (value ? { ...value, id: client(value.id) } : null);
  await insert(
    trx,
    'exit_documents',
    data.exitDocuments.map(({ movement_ref: movementRef, container_ref: containerRef, snapshot, ...d }) => ({
      ...d,
      document_number: renumber(d.document_number),
      movement_id: movement(movementRef),
      container_id: container(containerRef),
      snapshot: JSON.stringify({
        ...snapshot,
        booking: { ...snapshot.booking, id: booking(snapshot.booking.id) },
        shipper: card(snapshot.shipper),
        consignee: card(snapshot.consignee),
        vehicle: { ...snapshot.vehicle, id: vehicle(snapshot.vehicle.id) },
        driver: { ...snapshot.driver, id: driver(snapshot.driver.id) },
      }),
    }))
  );
  for (const { year, last_number: last } of data.counters) {
    const total = last + (shift.get(year) ?? 0);
    await trx.raw(
      `INSERT INTO exit_document_counters (year, last_number) VALUES (?, ?)
       ON CONFLICT (year) DO UPDATE SET last_number = GREATEST(exit_document_counters.last_number, EXCLUDED.last_number)`,
      [year, total]
    );
  }

  await insert(
    trx,
    'fuel_transactions',
    data.fuel.map(({ vehicle_ref: vehicleRef, ...f }) => ({ ...f, vehicle_id: vehicle(vehicleRef), updated_at: f.created_at }))
  );
}

exports.planOwnership = planOwnership;
