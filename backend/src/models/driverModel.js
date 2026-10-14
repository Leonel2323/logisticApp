const db = require('../config/db');
const { toE164, PHONE_EXAMPLES } = require('../utils/phone');

const TABLE = 'drivers';

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// Téléphone stocké au format international E.164 (+237699001122), comme pour les
// clients (contrainte drivers_phone_e164_check) ; une saisie illisible est refusée
// (400) plutôt que tronquée, une chaîne vide devient null.
function normalizeContacts(data) {
  const result = { ...data };
  if (typeof result.phone === 'string') {
    const raw = result.phone.trim();
    if (!raw) result.phone = null;
    else {
      const phone = toE164(raw);
      if (!phone) throw httpError(400, `Numéro de téléphone invalide : "${raw}". Formats acceptés : ${PHONE_EXAMPLES}.`);
      result.phone = phone;
    }
  }
  if (typeof result.email === 'string') result.email = result.email.trim() || null;
  return result;
}

// Chaque chauffeur avec son véhicule actif (au plus un : index vehicles_driver_active_unique),
// pour que les écrans sachent avant l'envoi qui est déjà affecté. Tri par nom, stable.
async function findAll() {
  return db(`${TABLE} as d`)
    .leftJoin('vehicles as v', function joinActiveVehicle() {
      this.on('v.driver_id', '=', 'd.id').andOnNull('v.deleted_at');
    })
    .select('d.*', 'v.id as vehicle_id', 'v.plate_number as vehicle_plate')
    .orderBy([
      { column: 'd.last_name', order: 'asc' },
      { column: 'd.first_name', order: 'asc' },
      { column: 'd.id', order: 'asc' },
    ]);
}

async function findById(id) {
  return db(TABLE).where({ id }).first();
}

async function create(data) {
  const [driver] = await db(TABLE).insert(normalizeContacts(data)).returning('*');
  return driver;
}

async function update(id, data) {
  const [driver] = await db(TABLE).where({ id }).update(normalizeContacts(data)).returning('*');
  return driver;
}

async function remove(id) {
  return db(TABLE).where({ id }).del();
}

module.exports = { findAll, findById, create, update, remove };
