const db = require('../config/db');
const auditLogModel = require('./auditLogModel');
const {
  VEHICLE_TYPES,
  ALL_VEHICLE_TYPES,
  LEGACY_TRAILER_TYPE,
  TRACTOR_SEMI_TYPE,
  VEHICLE_STATUSES,
  DEFAULT_VEHICLE_STATUS,
  VEHICLE_YEAR_MIN,
  maxVehicleYear,
} = require('../constants/vehicles');
const { normalizePlateNumber, PLATE_NUMBER_PATTERN } = require('../utils/plateNumber');
const { pageOf, pagination, escapeLike, fullName } = require('../utils/pagination');
const { effectiveStatus } = require('../constants/drivers');
const { drivingRefusal } = require('../utils/driverEligibility');

const TABLE = 'vehicles';

// Un véhicule supprimé garde sa ligne (deleted_at) : l'historique des missions reste nommé.
// Toutes les lectures et écritures de ce modèle ne voient que les véhicules actifs.

// Champs qu'une création ou une modification peut écrire ; le reste (id, deleted_at…) est ignoré.
// Le statut n'en fait pas partie : il suit la situation réelle (missions, maintenance).
const EDITABLE_FIELDS = ['plate_number', 'trailer_plate_number', 'type', 'brand', 'model', 'year', 'mileage', 'driver_id'];
const OPTIONAL_TEXT_FIELDS = ['brand', 'model'];

const RECENT_MISSIONS = 5;
const TOP_VEHICLES = 5;

// Contraintes uniques partielles (migrations 20261017000001 et 20261023000001).
const PLATE_UNIQUE = 'vehicles_plate_number_active_unique';
const TRAILER_UNIQUE = 'vehicles_trailer_plate_active_unique';
const DRIVER_UNIQUE = 'vehicles_driver_active_unique';

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

const plateTaken = (plate) => httpError(409, `L'immatriculation « ${plate} » est déjà utilisée par un autre véhicule.`);
const trailerTaken = (plate) => httpError(409, `L'immatriculation de semi-remorque « ${plate} » est déjà utilisée par un autre véhicule.`);
const driverNotFound = (id) => httpError(404, `Le chauffeur #${id} n'existe pas.`);
// Une ancienne remorque se rattache à son tracteur ; elle ne se conduit pas (aussi dans driverModel).
const TRAILER_HAS_NO_DRIVER = 'Une remorque seule (ancien type) ne reçoit pas de chauffeur : rattachez-la au tracteur qui la tire.';

/** Chauffeur tel qu'exposé : nom complet et téléphone entier (jamais tronqué). */
function toDriver(driver) {
  if (!driver) return null;
  return {
    id: driver.id,
    first_name: driver.first_name,
    last_name: driver.last_name,
    full_name: fullName(driver.first_name, driver.last_name),
    phone: driver.phone ?? null,
  };
}

// ---------------------------------------------------------------------------
// Lecture
// ---------------------------------------------------------------------------

// Véhicule (v) et son chauffeur (d) : jointure 1-1, le décompte reste celui des véhicules.
function listQuery() {
  return db(`${TABLE} as v`).leftJoin('drivers as d', 'd.id', 'v.driver_id').whereNull('v.deleted_at');
}

// Une mission (vehicle_missions) naît du traitement d'un conteneur avec ce véhicule ; une mission
// annulée (traitement annulé) ne compte pas. Tout mouvement, même annulé, fait partie de
// l'historique et interdit la suppression (l'écran le dit avant).
// Construites à l'appel : le modèle se charge sans connexion (tests qui remplacent db).
const counterColumns = () => [
  db.raw('(SELECT count(*)::int FROM vehicle_missions vm WHERE vm.vehicle_id = v.id AND vm.cancelled_at IS NULL) AS missions_count'),
  db.raw('(SELECT max(vm.started_at) FROM vehicle_missions vm WHERE vm.vehicle_id = v.id AND vm.cancelled_at IS NULL) AS last_mission_at'),
  db.raw('(SELECT vm.id FROM vehicle_missions vm WHERE vm.vehicle_id = v.id AND vm.ended_at IS NULL AND vm.cancelled_at IS NULL) AS open_mission_id'),
  db.raw('EXISTS (SELECT 1 FROM container_movements m WHERE m.vehicle_id = v.id) AS has_movements'),
  // Une transaction de carburant supprimée (logiquement) ne compte plus.
  db.raw('EXISTS (SELECT 1 FROM fuel_transactions f WHERE f.vehicle_id = v.id AND f.deleted_at IS NULL) AS has_fuel_transactions'),
];

const DRIVER_COLUMNS = ['d.first_name as driver_first_name', 'd.last_name as driver_last_name', 'd.phone as driver_phone'];

function applyFilters(query, { type, status, driver_id, has_driver, search } = {}) {
  if (type) query.where('v.type', type);
  if (status) query.where('v.status', status);
  if (driver_id) query.where('v.driver_id', driver_id);
  if (has_driver === true) query.whereNotNull('v.driver_id');
  if (has_driver === false) query.whereNull('v.driver_id');
  if (typeof search === 'string' && search.trim()) {
    const text = search.trim();
    const pattern = `%${escapeLike(text)}%`;
    // La plaque est stockée sans espace ni tiret : « LT-00 » doit trouver « LT0018 ».
    // Une recherche faite seulement de tirets ou d'espaces ne cherche pas dans la plaque
    // (le motif deviendrait « %% » et trouverait tous les véhicules).
    const plate = normalizePlateNumber(text);
    query.where((qb) => {
      if (plate) {
        qb.orWhereILike('v.plate_number', `%${escapeLike(plate)}%`).orWhereILike('v.trailer_plate_number', `%${escapeLike(plate)}%`);
      }
      qb.orWhereILike('v.brand', pattern)
        .orWhereILike('v.model', pattern)
        .orWhereRaw("concat_ws(' ', d.first_name, d.last_name) ILIKE ?", [pattern]);
    });
  }
  return query;
}

/** Ligne SQL → véhicule : colonnes du chauffeur regroupées dans `driver`. */
function toVehicle(row, extraDriverFields = []) {
  const { driver_first_name: first, driver_last_name: last, driver_phone: phone, ...vehicle } = row;
  const extras = Object.fromEntries(extraDriverFields.map((field) => [field, vehicle[`driver_${field}`] ?? null]));
  extraDriverFields.forEach((field) => delete vehicle[`driver_${field}`]);
  return {
    ...vehicle,
    driver: vehicle.driver_id ? { ...toDriver({ id: vehicle.driver_id, first_name: first, last_name: last, phone }), ...extras } : null,
  };
}

async function findAll(filters = {}) {
  const { page, limit, offset } = pageOf(filters);

  const countQuery = applyFilters(listQuery(), filters).count({ count: '*' }).first();
  // Départage par id : des véhicules importés ensemble partagent created_at,
  // et une page ne doit jamais répéter ni sauter une ligne.
  const dataQuery = applyFilters(listQuery(), filters)
    .select('v.*', ...DRIVER_COLUMNS, ...counterColumns())
    .orderByRaw('v.created_at DESC NULLS LAST, v.id DESC')
    .limit(limit)
    .offset(offset);

  const [{ count }, rows] = await Promise.all([countQuery, dataQuery]);
  return { data: rows.map((row) => toVehicle(row)), pagination: pagination(page, limit, count) };
}

// Missions du véhicule (vehicle_missions) avec leur conteneur, son booking, le client effectif
// (celui du conteneur, sinon celui du booking), le chauffeur, l'auteur du traitement et celui de
// la fin — jamais users.* (password_hash).
function missionsQuery(vehicleId) {
  return db('vehicle_missions as vm')
    .join('containers as c', 'c.id', 'vm.container_id')
    .leftJoin('container_movements as m', 'm.id', 'vm.movement_id')
    .leftJoin('bookings as b', 'b.id', 'c.booking_id')
    .leftJoin('clients as cl', function joinEffectiveClient() {
      this.on(db.raw('cl.id = COALESCE(c.client_id, b.client_id)'));
    })
    .leftJoin('drivers as d', 'd.id', 'vm.driver_id')
    .leftJoin('users as u', 'u.id', 'vm.created_by')
    .leftJoin('users as ue', 'ue.id', 'vm.ended_by')
    .where('vm.vehicle_id', vehicleId);
}

const MISSION_COLUMNS = [
  'vm.id',
  'vm.started_at',
  'vm.ended_at',
  'vm.cancelled_at',
  'm.cancel_reason',
  'c.id as container_id',
  'c.container_number',
  'c.type as container_type',
  'c.state as container_state',
  'b.id as booking_id',
  'b.booking_number',
  'b.deleted_at as booking_deleted_at',
  'cl.id as client_id',
  'cl.name as client_name',
  'd.id as driver_id',
  'd.first_name as driver_first_name',
  'd.last_name as driver_last_name',
  'u.full_name as recorded_by_name',
  'ue.full_name as ended_by_name',
];

/** État d'une mission : annulée (traitement annulé) prime, puis terminée, sinon en cours. */
function missionStatus(row) {
  if (row.cancelled_at) return 'annulee';
  return row.ended_at ? 'terminee' : 'en_cours';
}

function toMission(row) {
  return {
    id: row.id,
    status: missionStatus(row),
    started_at: row.started_at,
    ended_at: row.ended_at,
    cancelled_at: row.cancelled_at,
    cancel_reason: row.cancel_reason ?? null,
    container: { id: row.container_id, container_number: row.container_number, type: row.container_type, state: row.container_state },
    booking: row.booking_id
      ? { id: row.booking_id, booking_number: row.booking_number, is_deleted: row.booking_deleted_at != null }
      : null,
    client: row.client_id ? { id: row.client_id, name: row.client_name } : null,
    driver: row.driver_id ? { id: row.driver_id, full_name: fullName(row.driver_first_name, row.driver_last_name) } : null,
    recorded_by: row.recorded_by_name ?? null,
    ended_by: row.ended_by_name ?? null,
  };
}

/** order : « desc » (plus récentes d'abord) ou « asc » (ordre chronologique). */
function orderedMissions(vehicleId, order = 'desc') {
  const direction = order === 'asc' ? 'asc' : 'desc';
  return missionsQuery(vehicleId)
    .select(...MISSION_COLUMNS)
    .orderBy([
      { column: 'vm.started_at', order: direction },
      { column: 'vm.id', order: direction },
    ]);
}

async function findById(id) {
  const [row, missions] = await Promise.all([
    db(`${TABLE} as v`)
      .leftJoin('drivers as d', 'd.id', 'v.driver_id')
      .where('v.id', id)
      .whereNull('v.deleted_at')
      .select(
        'v.*',
        ...DRIVER_COLUMNS,
        'd.permit_number as driver_permit_number',
        'd.permit_category as driver_permit_category',
        'd.permit_expiry as driver_permit_expiry',
        'd.status as driver_status',
        'd.status_reason as driver_status_reason',
        ...counterColumns()
      )
      .first(),
    orderedMissions(id).limit(RECENT_MISSIONS),
  ]);
  if (!row) return null;
  const vehicle = toVehicle(row, ['permit_number', 'permit_category', 'permit_expiry', 'status', 'status_reason']);
  // Statut réel du chauffeur : un permis échu le met hors service (la fiche le signale).
  if (vehicle.driver) Object.assign(vehicle.driver, effectiveStatus(vehicle.driver));
  return { ...vehicle, recent_missions: missions.map(toMission) };
}

/** Véhicule actif portant cette plaque (saisie normalisée) ; sert aussi à l'idempotence de l'import. */
async function findByPlateNumber(plate_number, trx = db) {
  return trx(TABLE).where({ plate_number: normalizePlateNumber(plate_number) }).whereNull('deleted_at').first();
}

// Recherche groupée (import Excel) : une requête au lieu d'une par véhicule. Un tracteur est aussi
// trouvé par la plaque de sa semi-remorque.
async function findByPlateNumbers(plates) {
  if (plates.length === 0) return [];
  return db(TABLE)
    .where((qb) => qb.whereIn('plate_number', plates).orWhereIn('trailer_plate_number', plates))
    .whereNull('deleted_at')
    .select('*');
}

async function getMissions(id, filters = {}) {
  const vehicle = await activeVehicle(db, id);
  if (!vehicle) return null;

  const { page, limit, offset } = pageOf(filters);
  const [{ count }, rows] = await Promise.all([
    missionsQuery(id).count({ count: '*' }).first(),
    orderedMissions(id, filters.order).limit(limit).offset(offset),
  ]);
  return { data: rows.map(toMission), pagination: pagination(page, limit, count) };
}

const zeros = (values) => Object.fromEntries(values.map((value) => [value, 0]));

async function getStats() {
  const [groups, top] = await Promise.all([
    db(TABLE)
      .whereNull('deleted_at')
      .groupBy('type', 'status')
      .select('type', 'status', db.raw('count(*)::int AS count'), db.raw('count(driver_id)::int AS with_driver')),
    db(`${TABLE} as v`)
      .join('vehicle_missions as vm', 'vm.vehicle_id', 'v.id')
      .whereNull('v.deleted_at')
      .whereNull('vm.cancelled_at')
      .groupBy('v.id')
      .select(
        'v.id',
        'v.plate_number',
        'v.trailer_plate_number',
        'v.type',
        'v.status',
        db.raw('count(vm.id)::int AS missions_count'),
        db.raw('max(vm.started_at) AS last_mission_at')
      )
      .orderBy([
        { column: 'missions_count', order: 'desc' },
        { column: 'v.plate_number', order: 'asc' },
      ])
      .limit(TOP_VEHICLES),
  ]);

  // Toujours les types actuels (même à zéro) ; une ancienne remorque n'apparaît que s'il en reste.
  const byType = zeros(VEHICLE_TYPES);
  const byStatus = zeros(VEHICLE_STATUSES);
  let total = 0;
  let withDriver = 0;
  groups.forEach((group) => {
    const count = Number(group.count);
    total += count;
    withDriver += Number(group.with_driver);
    if (group.type in byType || ALL_VEHICLE_TYPES.includes(group.type)) byType[group.type] = (byType[group.type] ?? 0) + count;
    if (group.status in byStatus) byStatus[group.status] += count;
  });

  return {
    total,
    by_type: byType,
    by_status: byStatus,
    available: byStatus.disponible,
    in_mission: byStatus.en_mission,
    in_maintenance: byStatus.maintenance,
    with_driver: withDriver,
    without_driver: total - withDriver,
    top_vehicles: top.map((vehicle) => ({ ...vehicle, missions_count: Number(vehicle.missions_count) })),
  };
}

// ---------------------------------------------------------------------------
// Écriture — trx : transaction de l'appelant (journal d'audit) ; par défaut, la connexion.
// ---------------------------------------------------------------------------

function activeVehicle(trx, id, { lock = false } = {}) {
  const query = trx(TABLE).where({ id }).whereNull('deleted_at');
  if (lock) query.forUpdate();
  return query.first();
}

function normalizedPlate(raw, label) {
  if (raw == null || (typeof raw === 'string' && !raw.trim())) return null;
  const plate = normalizePlateNumber(String(raw));
  if (!PLATE_NUMBER_PATTERN.test(plate)) {
    throw httpError(
      400,
      `${label} est invalide : « ${String(raw).trim()} ». Elle doit contenir 4 à 50 lettres et chiffres ` +
        '(ex. TRSRLT0018) ; les espaces et tirets sont retirés automatiquement.'
    );
  }
  return plate;
}

/**
 * Données écrivables, nettoyées et contrôlées (400 avec un message actionnable).
 * `current` : véhicule enregistré (modification) ; la règle des deux immatriculations porte sur
 * le résultat. `allowMissingTrailer` : import Excel d'un tracteur sans semi-remorque connue.
 */
function prepare(input, { creating, current = null, allowMissingTrailer = false }) {
  if ('status' in input && input.status !== undefined) {
    throw httpError(400, 'Le statut ne se saisit pas : il change par les missions et la maintenance du véhicule.');
  }
  const data = Object.fromEntries(EDITABLE_FIELDS.filter((field) => field in input).map((field) => [field, input[field]]));

  if ('plate_number' in data || creating) {
    data.plate_number = normalizedPlate(data.plate_number, "L'immatriculation");
    if (!data.plate_number) throw httpError(400, "L'immatriculation est obligatoire.");
  }
  if ('trailer_plate_number' in data) data.trailer_plate_number = normalizedPlate(data.trailer_plate_number, "L'immatriculation de la semi-remorque");
  if ('type' in data || creating) {
    if (data.type == null || data.type === '') throw httpError(400, 'Le type de véhicule est obligatoire.');
    if (!VEHICLE_TYPES.includes(data.type)) {
      throw httpError(400, 'Type de véhicule invalide : choisissez « Tracteur + semi-remorque » ou « Camion porteur ».');
    }
  }

  // Deux immatriculations pour un tracteur + semi-remorque, une seule pour un camion porteur.
  const type = data.type ?? current?.type;
  const plate = data.plate_number ?? current?.plate_number;
  const trailer = 'trailer_plate_number' in data ? data.trailer_plate_number : current?.trailer_plate_number ?? null;
  const touched = creating || 'type' in data || 'plate_number' in data || 'trailer_plate_number' in data;
  if (touched && type === TRACTOR_SEMI_TYPE && !trailer && !allowMissingTrailer) {
    throw httpError(400, "L'immatriculation de la semi-remorque est obligatoire pour un tracteur + semi-remorque.");
  }
  if (type !== TRACTOR_SEMI_TYPE && trailer) {
    throw httpError(400, "Un camion porteur n'a qu'une immatriculation : retirez celle de la semi-remorque.");
  }
  if (trailer && trailer === plate) {
    throw httpError(400, 'Les immatriculations du tracteur et de la semi-remorque doivent être différentes.');
  }

  if (creating) data.status = DEFAULT_VEHICLE_STATUS;
  OPTIONAL_TEXT_FIELDS.forEach((field) => {
    if (field in data) data[field] = typeof data[field] === 'string' ? data[field].trim() || null : data[field] ?? null;
  });
  if (data.year != null) {
    const max = maxVehicleYear();
    if (!Number.isInteger(Number(data.year)) || Number(data.year) < VEHICLE_YEAR_MIN || Number(data.year) > max) {
      throw httpError(400, `L'année doit être comprise entre ${VEHICLE_YEAR_MIN} et ${max}.`);
    }
    data.year = Number(data.year);
  }
  if (data.mileage != null) {
    if (!Number.isInteger(Number(data.mileage)) || Number(data.mileage) < 0) {
      throw httpError(400, 'Le kilométrage doit être un nombre entier positif ou nul.');
    }
    data.mileage = Number(data.mileage);
  }
  if ('driver_id' in data && (data.driver_id === '' || data.driver_id === undefined)) data.driver_id = null;
  return data;
}

/**
 * Une immatriculation ne désigne qu'un véhicule actif : ni la plaque d'un autre tracteur ou
 * porteur, ni la semi-remorque d'un autre tracteur (unicité croisée des deux colonnes).
 */
async function assertPlatesFree(trx, { plate, trailer }, excludeId = null) {
  const others = () => {
    const query = trx(TABLE).whereNull('deleted_at');
    if (excludeId) query.whereNot({ id: excludeId });
    return query;
  };
  if (plate && (await others().where((qb) => qb.where({ plate_number: plate }).orWhere({ trailer_plate_number: plate })).first())) {
    throw plateTaken(plate);
  }
  if (trailer && (await others().where((qb) => qb.where({ plate_number: trailer }).orWhere({ trailer_plate_number: trailer })).first())) {
    throw trailerTaken(trailer);
  }
}

/**
 * Chauffeur existant, en service, au permis adapté au véhicule et libre : sinon 404, ou 409 (hors
 * service, permis échu ou d'une autre catégorie, conduit déjà un autre véhicule actif).
 * Avec `lock`, sa ligne est verrouillée : deux affectations simultanées du même chauffeur
 * passent l'une après l'autre (l'index unique reste le dernier rempart).
 */
async function availableDriver(trx, driverId, { vehicleId = null, vehicleType = null, lock = false } = {}) {
  // Un chauffeur supprimé n'existe plus pour l'affectation.
  const driverQuery = trx('drivers').where({ id: driverId }).whereNull('deleted_at');
  if (lock) driverQuery.forUpdate();
  const driver = await driverQuery.first();
  if (!driver) throw driverNotFound(driverId);
  const refusal = drivingRefusal(driver, { vehicleType });
  if (refusal) throw httpError(409, refusal);

  const busyQuery = trx(TABLE).where({ driver_id: driverId }).whereNull('deleted_at');
  if (vehicleId) busyQuery.whereNot({ id: vehicleId });
  const busy = await busyQuery.select('id', 'plate_number').first();
  if (busy) {
    throw httpError(
      409,
      `${fullName(driver.first_name, driver.last_name)} conduit déjà le véhicule ${busy.plate_number}. ` +
        "Retirez-le de ce véhicule avant de l'affecter ici."
    );
  }
  return driver;
}

/** Collision détectée par la base (écritures simultanées) → même message qu'à la vérification. */
function translateUniqueViolation(err, plate, trailer = null) {
  if (err?.code !== '23505') return err;
  if (err.constraint === PLATE_UNIQUE) return plateTaken(plate);
  if (err.constraint === TRAILER_UNIQUE) return trailerTaken(trailer);
  if (err.constraint === DRIVER_UNIQUE) {
    return httpError(409, "Ce chauffeur vient d'être affecté à un autre véhicule. Actualisez la page puis réessayez.");
  }
  return err;
}

// Le modèle contrôle lui-même ses données : l'import Excel l'appelle sans Joi.
// options.allowMissingTrailer : import d'un tracteur dont la semi-remorque n'est pas connue.
async function create(input, trx = db, { allowMissingTrailer = false } = {}) {
  const data = prepare(input, { creating: true, allowMissingTrailer });
  await assertPlatesFree(trx, { plate: data.plate_number, trailer: data.trailer_plate_number });
  if (data.driver_id) await availableDriver(trx, data.driver_id, { vehicleType: data.type });

  try {
    const [vehicle] = await trx(TABLE).insert(data).returning('*');
    return vehicle;
  } catch (err) {
    throw translateUniqueViolation(err, data.plate_number, data.trailer_plate_number);
  }
}

async function update(id, input, trx = db) {
  const current = await activeVehicle(trx, id);
  if (!current) return null;

  const data = prepare(input, { creating: false, current });
  // Le chauffeur ne change que par assignDriver / unassignDriver, tracés au journal d'audit.
  if ('driver_id' in data) {
    if ((data.driver_id ?? null) !== (current.driver_id ?? null)) {
      throw httpError(400, 'Pour changer de chauffeur, utilisez « Affecter un chauffeur » : chaque changement est tracé.');
    }
    delete data.driver_id;
  }
  if (data.plate_number === current.plate_number) delete data.plate_number;
  if ('trailer_plate_number' in data && data.trailer_plate_number === (current.trailer_plate_number ?? null)) delete data.trailer_plate_number;
  // Le nouveau type doit rester conduisible par le chauffeur affecté (catégorie de son permis).
  if (data.type && data.type !== current.type && current.driver_id) {
    const driver = await trx('drivers').where({ id: current.driver_id }).first();
    const refusal = driver && drivingRefusal(driver, { vehicleType: data.type, only: 'permit' });
    if (refusal) throw httpError(409, `${refusal} Retirez ce chauffeur du véhicule avant de changer son type.`);
  }
  await assertPlatesFree(trx, { plate: data.plate_number, trailer: data.trailer_plate_number }, id);
  if (Object.keys(data).length === 0) return current;

  try {
    const [vehicle] = await trx(TABLE).where({ id }).whereNull('deleted_at').update(data).returning('*');
    return vehicle || null;
  } catch (err) {
    throw translateUniqueViolation(err, data.plate_number, data.trailer_plate_number);
  }
}

/** trx de l'appelant, sinon une transaction propre (les verrous n'ont de sens que dedans). */
function inTransaction(trx, work) {
  return trx ? work(trx) : db.transaction(work);
}

/**
 * Suppression logique : deleted_at renseigné et chauffeur libéré ; la ligne reste pour que
 * l'historique garde la plaque. Refusée (409) en mission, avec un historique de mouvements
 * ou des transactions de carburant.
 * @returns le véhicule supprimé avec `previous_driver_id`, ou null s'il n'existe pas.
 */
async function remove(id, trx = null) {
  return inTransaction(trx, async (t) => {
    const vehicle = await activeVehicle(t, id, { lock: true });
    if (!vehicle) return null;
    if (vehicle.status === 'en_mission') {
      throw httpError(409, 'Ce véhicule est en mission : terminez la mission avant de le supprimer.');
    }

    const counts = await t
      .select(
        t.raw('(SELECT count(*)::int FROM container_movements WHERE vehicle_id = ?) AS movements', [id]),
        t.raw('(SELECT count(*)::int FROM fuel_transactions WHERE vehicle_id = ? AND deleted_at IS NULL) AS fuel_transactions', [id])
      )
      .first();
    const movements = Number(counts?.movements ?? 0);
    const fuel = Number(counts?.fuel_transactions ?? 0);
    if (movements > 0) {
      throw httpError(
        409,
        `Impossible de supprimer ce véhicule : il figure dans ${movements} mouvement(s) de conteneur, dont l'historique doit être conservé.`
      );
    }
    if (fuel > 0) {
      throw httpError(409, `Impossible de supprimer ce véhicule : il a ${fuel} transaction(s) de carburant enregistrée(s).`);
    }

    const [deleted] = await t(TABLE)
      .where({ id })
      .whereNull('deleted_at')
      .update({ deleted_at: t.raw('CURRENT_TIMESTAMP'), driver_id: null })
      .returning('*');
    return deleted ? { ...deleted, previous_driver_id: vehicle.driver_id ?? null } : null;
  });
}

/**
 * Affecte un chauffeur (transaction, lignes du véhicule et du chauffeur verrouillées).
 * 404 chauffeur inconnu ; 409 déjà affecté ici ou conduisant un autre véhicule actif.
 * Un chauffeur déjà présent sur le véhicule est remplacé (`previous_driver_id`).
 * @returns le véhicule avec `driver` et `previous_driver_id`, ou null s'il n'existe pas.
 */
async function assignDriver(id, driverId, trx = null) {
  return inTransaction(trx, async (t) => {
    const vehicle = await activeVehicle(t, id, { lock: true });
    if (!vehicle) return null;
    if (vehicle.type === LEGACY_TRAILER_TYPE) throw httpError(409, TRAILER_HAS_NO_DRIVER);

    if (Number(vehicle.driver_id) === Number(driverId)) {
      const driver = await t('drivers').where({ id: driverId }).first();
      if (!driver) throw driverNotFound(driverId);
      throw httpError(409, `${fullName(driver.first_name, driver.last_name)} est déjà affecté à ce véhicule.`);
    }
    // Même règle que unassignDriver : pas de changement de chauffeur en cours de mission.
    if (vehicle.status === 'en_mission' && vehicle.driver_id) {
      throw httpError(409, 'Ce véhicule est en mission : son chauffeur ne peut pas être remplacé avant la fin de la mission.');
    }
    const driver = await availableDriver(t, driverId, { vehicleId: id, vehicleType: vehicle.type, lock: true });

    try {
      const [updated] = await t(TABLE).where({ id }).whereNull('deleted_at').update({ driver_id: driverId }).returning('*');
      return { ...updated, previous_driver_id: vehicle.driver_id ?? null, driver: toDriver(driver) };
    } catch (err) {
      throw translateUniqueViolation(err, vehicle.plate_number);
    }
  });
}

/**
 * Retire le chauffeur du véhicule (transaction, ligne verrouillée). 409 si aucun chauffeur
 * n'est affecté ou si le véhicule est en mission.
 * @returns le véhicule avec `previous_driver_id` et `previous_driver`, ou null s'il n'existe pas.
 */
async function unassignDriver(id, trx = null) {
  return inTransaction(trx, async (t) => {
    const vehicle = await activeVehicle(t, id, { lock: true });
    if (!vehicle) return null;
    if (!vehicle.driver_id) throw httpError(409, "Aucun chauffeur n'est affecté à ce véhicule.");
    if (vehicle.status === 'en_mission') {
      throw httpError(409, 'Ce véhicule est en mission : son chauffeur ne peut pas être retiré avant la fin de la mission.');
    }

    const previous = await t('drivers').where({ id: vehicle.driver_id }).first();
    const [updated] = await t(TABLE).where({ id }).whereNull('deleted_at').update({ driver_id: null }).returning('*');
    return { ...updated, previous_driver_id: vehicle.driver_id, previous_driver: toDriver(previous) };
  });
}

// ---------------------------------------------------------------------------
// Statut : missions et maintenance (la seule façon de le faire changer)
// ---------------------------------------------------------------------------

const notInMission = () => httpError(409, "Ce véhicule n'est pas en mission.");

/**
 * Termine la mission en cours (transaction, véhicule verrouillé) : elle reçoit sa date de fin et
 * son auteur, et le véhicule redevient « disponible » (une seule mission à la fois : aucune autre
 * ne reste ouverte). `missionId`, s'il est donné, doit être la mission en cours.
 * Un véhicule passé « en mission » avant le suivi des missions (aucune mission ouverte) redevient
 * aussi « disponible ».
 * @returns { vehicle, mission } ou null si le véhicule n'existe pas.
 */
async function endMission(id, { missionId = null, userId = null } = {}, trx = null) {
  return inTransaction(trx, async (t) => {
    const vehicle = await activeVehicle(t, id, { lock: true });
    if (!vehicle) return null;
    if (vehicle.status !== 'en_mission') throw notInMission();

    const open = await t('vehicle_missions').where({ vehicle_id: id }).whereNull('ended_at').whereNull('cancelled_at').first();
    if (missionId && Number(open?.id) !== Number(missionId)) {
      throw httpError(409, "Cette mission n'est plus en cours : actualisez la page.");
    }
    let mission = null;
    if (open) {
      [mission] = await t('vehicle_missions')
        .where({ id: open.id })
        .whereNull('ended_at')
        .update({ ended_at: t.fn.now(), ended_by: userId })
        .returning('*');
    }
    const [updated] = await t(TABLE).where({ id }).whereNull('deleted_at').update({ status: 'disponible' }).returning('*');
    return { vehicle: updated, mission };
  });
}

/** Entrée en maintenance : seulement depuis « disponible » (une mission se termine d'abord). */
async function startMaintenance(id, trx = null) {
  return inTransaction(trx, async (t) => {
    const vehicle = await activeVehicle(t, id, { lock: true });
    if (!vehicle) return null;
    if (vehicle.status === 'maintenance') throw httpError(409, 'Ce véhicule est déjà en maintenance.');
    if (vehicle.status === 'en_mission') {
      throw httpError(409, 'Ce véhicule est en mission : terminez la mission avant de le mettre en maintenance.');
    }
    const [updated] = await t(TABLE).where({ id }).whereNull('deleted_at').update({ status: 'maintenance' }).returning('*');
    return updated;
  });
}

/** Fin de maintenance, confirmée par l'utilisateur : le véhicule redevient « disponible ». */
async function endMaintenance(id, trx = null) {
  return inTransaction(trx, async (t) => {
    const vehicle = await activeVehicle(t, id, { lock: true });
    if (!vehicle) return null;
    if (vehicle.status !== 'maintenance') throw httpError(409, "Ce véhicule n'est pas en maintenance.");
    const [updated] = await t(TABLE).where({ id }).whereNull('deleted_at').update({ status: 'disponible' }).returning('*');
    return updated;
  });
}

/**
 * Rattache une ancienne remorque (type REMORQUE) à un tracteur + semi-remorque qui n'a pas encore
 * de semi-remorque : la plaque de la remorque devient celle de la semi-remorque du tracteur, et la
 * remorque est archivée (suppression logique, chauffeur libéré) — rien n'est effacé.
 * @returns { tractor, trailer, previous_driver_id } ou null si la remorque n'existe pas.
 */
async function attachToTractor(trailerId, tractorId, trx = null) {
  return inTransaction(trx, async (t) => {
    const trailer = await activeVehicle(t, trailerId, { lock: true });
    if (!trailer) return null;
    if (trailer.type !== LEGACY_TRAILER_TYPE) {
      throw httpError(409, 'Seule une remorque (ancien type) peut être rattachée à un tracteur.');
    }
    if (trailer.status === 'en_mission') {
      throw httpError(409, 'Cette remorque est marquée en mission : terminez la mission avant de la rattacher.');
    }
    const tractor = await activeVehicle(t, tractorId, { lock: true });
    if (!tractor) throw httpError(404, `Le tracteur #${tractorId} n'existe pas.`);
    if (tractor.type !== TRACTOR_SEMI_TYPE) {
      throw httpError(409, `${tractor.plate_number} n'est pas un tracteur + semi-remorque : choisissez un tracteur.`);
    }
    if (tractor.trailer_plate_number) {
      throw httpError(409, `Le tracteur ${tractor.plate_number} a déjà une semi-remorque (${tractor.trailer_plate_number}).`);
    }

    // La remorque est archivée d'abord : sa plaque se libère pour le tracteur.
    await t(TABLE)
      .where({ id: trailerId })
      .whereNull('deleted_at')
      .update({ deleted_at: t.raw('CURRENT_TIMESTAMP'), driver_id: null });
    try {
      const [updated] = await t(TABLE)
        .where({ id: tractorId })
        .whereNull('deleted_at')
        .update({ trailer_plate_number: trailer.plate_number })
        .returning('*');
      return { tractor: updated, trailer, previous_driver_id: trailer.driver_id ?? null };
    } catch (err) {
      throw translateUniqueViolation(err, tractor.plate_number, trailer.plate_number);
    }
  });
}

/**
 * Ligne telle qu'en base, relevée pour le journal d'audit (avant / après une modification, avant
 * une suppression), avec son auteur : celui de son entrée de création au journal (null pour un
 * enregistrement importé). null si absente.
 */
async function findForAudit(id, trx = db) {
  const row = await trx(TABLE).where({ id }).whereNull('deleted_at').first();
  if (!row) return null;
  const creator = await auditLogModel.findCreator('vehicles', id, trx);
  return { ...row, created_by: creator?.user_id ?? null };
}

module.exports = {
  findForAudit,
  endMission,
  startMaintenance,
  endMaintenance,
  attachToTractor,
  findAll,
  findById,
  findByPlateNumber,
  findByPlateNumbers,
  create,
  update,
  remove,
  assignDriver,
  unassignDriver,
  getMissions,
  getStats,
};
