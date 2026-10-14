const db = require('../config/db');
const {
  VEHICLE_TYPES,
  VEHICLE_STATUSES,
  DEFAULT_VEHICLE_STATUS,
  VEHICLE_YEAR_MIN,
  maxVehicleYear,
} = require('../constants/vehicles');
const { normalizePlateNumber, PLATE_NUMBER_PATTERN } = require('../utils/plateNumber');

const TABLE = 'vehicles';

// Un véhicule supprimé garde sa ligne (deleted_at) : l'historique des missions reste nommé.
// Toutes les lectures et écritures de ce modèle ne voient que les véhicules actifs.

// Champs qu'une création ou une modification peut écrire ; le reste (id, deleted_at…) est ignoré.
const EDITABLE_FIELDS = ['plate_number', 'type', 'status', 'brand', 'model', 'year', 'mileage', 'driver_id'];
const OPTIONAL_TEXT_FIELDS = ['brand', 'model'];

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;
const RECENT_MISSIONS = 5;
const TOP_VEHICLES = 5;

// Contraintes uniques partielles (migration 20261017000001).
const PLATE_UNIQUE = 'vehicles_plate_number_active_unique';
const DRIVER_UNIQUE = 'vehicles_driver_active_unique';

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

const plateTaken = (plate) => httpError(409, `L'immatriculation « ${plate} » est déjà utilisée par un autre véhicule.`);
const driverNotFound = (id) => httpError(404, `Le chauffeur #${id} n'existe pas.`);

// % et _ sont des jokers de LIKE : « ?search=_ » renverrait tous les véhicules.
function escapeLike(text) {
  return text.replace(/[\\%_]/g, '\\$&');
}

function pageOf(filters) {
  const page = Number(filters.page) > 0 ? Math.floor(Number(filters.page)) : 1;
  const limit = Number(filters.limit) > 0 ? Math.min(Math.floor(Number(filters.limit)), MAX_LIMIT) : DEFAULT_LIMIT;
  return { page, limit, offset: (page - 1) * limit };
}

function pagination(page, limit, count) {
  const total = Number(count);
  return { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) };
}

const fullName = (first, last) => [first, last].filter(Boolean).join(' ') || null;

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

// Une mission est un mouvement de conteneur non annulé ; tout mouvement, même annulé,
// fait partie de l'historique et interdit la suppression (l'écran le dit avant).
// Construites à l'appel : le modèle se charge sans connexion (tests qui remplacent db).
const counterColumns = () => [
  db.raw('(SELECT count(*)::int FROM container_movements m WHERE m.vehicle_id = v.id AND m.cancelled_at IS NULL) AS missions_count'),
  db.raw('(SELECT max(m.movement_datetime) FROM container_movements m WHERE m.vehicle_id = v.id AND m.cancelled_at IS NULL) AS last_mission_at'),
  db.raw('EXISTS (SELECT 1 FROM container_movements m WHERE m.vehicle_id = v.id) AS has_movements'),
  db.raw('EXISTS (SELECT 1 FROM fuel_transactions f WHERE f.vehicle_id = v.id) AS has_fuel_transactions'),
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
      if (plate) qb.orWhereILike('v.plate_number', `%${escapeLike(plate)}%`);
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

// Missions : mouvements du véhicule avec conteneur, booking, client effectif (celui du
// conteneur, sinon celui du booking), chauffeur et auteur — jamais users.* (password_hash).
function missionsQuery(vehicleId) {
  return db('container_movements as m')
    .join('containers as c', 'c.id', 'm.container_id')
    .leftJoin('bookings as b', 'b.id', 'c.booking_id')
    .leftJoin('clients as cl', function joinEffectiveClient() {
      this.on(db.raw('cl.id = COALESCE(c.client_id, b.client_id)'));
    })
    .leftJoin('drivers as d', 'd.id', 'm.driver_id')
    .leftJoin('users as u', 'u.id', 'm.user_id')
    .where('m.vehicle_id', vehicleId);
}

const MISSION_COLUMNS = [
  'm.id',
  'm.movement_type',
  'm.movement_datetime',
  'm.cancelled_at',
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
];

function toMission(row) {
  return {
    id: row.id,
    movement_type: row.movement_type,
    movement_datetime: row.movement_datetime,
    is_cancelled: row.cancelled_at != null,
    cancelled_at: row.cancelled_at,
    cancel_reason: row.cancel_reason,
    container: { id: row.container_id, container_number: row.container_number, type: row.container_type, state: row.container_state },
    booking: row.booking_id
      ? { id: row.booking_id, booking_number: row.booking_number, is_deleted: row.booking_deleted_at != null }
      : null,
    client: row.client_id ? { id: row.client_id, name: row.client_name } : null,
    driver: row.driver_id ? { id: row.driver_id, full_name: fullName(row.driver_first_name, row.driver_last_name) } : null,
    recorded_by: row.recorded_by_name ?? null,
  };
}

function orderedMissions(vehicleId) {
  return missionsQuery(vehicleId)
    .select(...MISSION_COLUMNS)
    .orderBy([
      { column: 'm.movement_datetime', order: 'desc' },
      { column: 'm.id', order: 'desc' },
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
        ...counterColumns()
      )
      .first(),
    orderedMissions(id).limit(RECENT_MISSIONS),
  ]);
  if (!row) return null;
  return { ...toVehicle(row, ['permit_number', 'permit_category', 'permit_expiry']), recent_missions: missions.map(toMission) };
}

/** Véhicule actif portant cette plaque (saisie normalisée) ; sert aussi à l'idempotence de l'import. */
async function findByPlateNumber(plate_number, trx = db) {
  return trx(TABLE).where({ plate_number: normalizePlateNumber(plate_number) }).whereNull('deleted_at').first();
}

// Recherche groupée (import Excel) : une requête au lieu d'une par véhicule.
async function findByPlateNumbers(plates) {
  if (plates.length === 0) return [];
  return db(TABLE).whereIn('plate_number', plates).whereNull('deleted_at').select('*');
}

async function getMissions(id, filters = {}) {
  const vehicle = await activeVehicle(db, id);
  if (!vehicle) return null;

  const { page, limit, offset } = pageOf(filters);
  const [{ count }, rows] = await Promise.all([
    missionsQuery(id).count({ count: '*' }).first(),
    orderedMissions(id).limit(limit).offset(offset),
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
      .join('container_movements as m', 'm.vehicle_id', 'v.id')
      .whereNull('v.deleted_at')
      .whereNull('m.cancelled_at')
      .groupBy('v.id')
      .select(
        'v.id',
        'v.plate_number',
        'v.type',
        'v.status',
        db.raw('count(m.id)::int AS missions_count'),
        db.raw('max(m.movement_datetime) AS last_mission_at')
      )
      .orderBy([
        { column: 'missions_count', order: 'desc' },
        { column: 'v.plate_number', order: 'asc' },
      ])
      .limit(TOP_VEHICLES),
  ]);

  const byType = zeros(VEHICLE_TYPES);
  const byStatus = zeros(VEHICLE_STATUSES);
  let total = 0;
  let withDriver = 0;
  groups.forEach((group) => {
    const count = Number(group.count);
    total += count;
    withDriver += Number(group.with_driver);
    if (group.type in byType) byType[group.type] += count;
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

/** Données écrivables, nettoyées et contrôlées (400 avec un message actionnable). */
function prepare(input, { creating }) {
  const data = Object.fromEntries(EDITABLE_FIELDS.filter((field) => field in input).map((field) => [field, input[field]]));

  if ('plate_number' in data || creating) {
    const raw = data.plate_number;
    if (raw == null || (typeof raw === 'string' && !raw.trim())) throw httpError(400, "L'immatriculation est obligatoire.");
    data.plate_number = normalizePlateNumber(String(raw));
    if (!PLATE_NUMBER_PATTERN.test(data.plate_number)) {
      throw httpError(
        400,
        `Immatriculation invalide : « ${String(raw).trim()} ». Elle doit contenir 4 à 50 lettres et chiffres ` +
          '(ex. TRSRLT0018) ; les espaces et tirets sont retirés automatiquement.'
      );
    }
  }
  if ('type' in data || creating) {
    if (data.type == null || data.type === '') throw httpError(400, 'Le type de véhicule est obligatoire.');
    if (!VEHICLE_TYPES.includes(data.type)) {
      throw httpError(400, `Type de véhicule invalide : « ${data.type} ». Valeurs acceptées : ${VEHICLE_TYPES.join(', ')}.`);
    }
  }
  if (creating && data.status === undefined) data.status = DEFAULT_VEHICLE_STATUS;
  if ('status' in data && !VEHICLE_STATUSES.includes(data.status)) {
    throw httpError(400, `Statut invalide : « ${data.status ?? ''} ». Valeurs acceptées : ${VEHICLE_STATUSES.join(', ')}.`);
  }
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

async function assertPlateFree(trx, plate, excludeId = null) {
  const query = trx(TABLE).where({ plate_number: plate }).whereNull('deleted_at');
  if (excludeId) query.whereNot({ id: excludeId });
  if (await query.first()) throw plateTaken(plate);
}

/**
 * Chauffeur existant et libre : sinon 404, ou 409 s'il conduit déjà un autre véhicule actif.
 * Avec `lock`, sa ligne est verrouillée : deux affectations simultanées du même chauffeur
 * passent l'une après l'autre (l'index unique reste le dernier rempart).
 */
async function availableDriver(trx, driverId, { vehicleId = null, lock = false } = {}) {
  const driverQuery = trx('drivers').where({ id: driverId });
  if (lock) driverQuery.forUpdate();
  const driver = await driverQuery.first();
  if (!driver) throw driverNotFound(driverId);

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
function translateUniqueViolation(err, plate) {
  if (err?.code !== '23505') return err;
  if (err.constraint === PLATE_UNIQUE) return plateTaken(plate);
  if (err.constraint === DRIVER_UNIQUE) {
    return httpError(409, "Ce chauffeur vient d'être affecté à un autre véhicule. Actualisez la page puis réessayez.");
  }
  return err;
}

// Le modèle contrôle lui-même ses données : l'import Excel l'appelle sans Joi.
async function create(input, trx = db) {
  const data = prepare(input, { creating: true });
  await assertPlateFree(trx, data.plate_number);
  if (data.driver_id) await availableDriver(trx, data.driver_id);

  try {
    const [vehicle] = await trx(TABLE).insert(data).returning('*');
    return vehicle;
  } catch (err) {
    throw translateUniqueViolation(err, data.plate_number);
  }
}

async function update(id, input, trx = db) {
  const current = await activeVehicle(trx, id);
  if (!current) return null;

  const data = prepare(input, { creating: false });
  // Le chauffeur ne change que par assignDriver / unassignDriver, tracés au journal d'audit.
  if ('driver_id' in data) {
    if ((data.driver_id ?? null) !== (current.driver_id ?? null)) {
      throw httpError(400, 'Pour changer de chauffeur, utilisez « Affecter un chauffeur » : chaque changement est tracé.');
    }
    delete data.driver_id;
  }
  if (data.plate_number === current.plate_number) delete data.plate_number;
  if (data.plate_number) await assertPlateFree(trx, data.plate_number, id);
  if (Object.keys(data).length === 0) return current;

  try {
    const [vehicle] = await trx(TABLE).where({ id }).whereNull('deleted_at').update(data).returning('*');
    return vehicle || null;
  } catch (err) {
    throw translateUniqueViolation(err, data.plate_number);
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
      throw httpError(409, 'Ce véhicule est en mission : passez-le en « disponible » ou « maintenance » avant de le supprimer.');
    }

    const counts = await t
      .select(
        t.raw('(SELECT count(*)::int FROM container_movements WHERE vehicle_id = ?) AS movements', [id]),
        t.raw('(SELECT count(*)::int FROM fuel_transactions WHERE vehicle_id = ?) AS fuel_transactions', [id])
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

    if (Number(vehicle.driver_id) === Number(driverId)) {
      const driver = await t('drivers').where({ id: driverId }).first();
      if (!driver) throw driverNotFound(driverId);
      throw httpError(409, `${fullName(driver.first_name, driver.last_name)} est déjà affecté à ce véhicule.`);
    }
    // Même règle que unassignDriver : pas de changement de chauffeur en cours de mission.
    if (vehicle.status === 'en_mission' && vehicle.driver_id) {
      throw httpError(409, 'Ce véhicule est en mission : son chauffeur ne peut pas être remplacé avant la fin de la mission.');
    }
    const driver = await availableDriver(t, driverId, { vehicleId: id, lock: true });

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

module.exports = {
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
