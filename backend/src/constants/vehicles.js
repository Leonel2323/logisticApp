// Source unique des valeurs de véhicule (modèle, validation Joi, stats, import Excel, seed).
// Doit rester aligné sur les contraintes en base (vehicles_type_check, vehicles_status_check,
// vehicles_year_check) : un test le vérifie.
const VEHICLE_TYPES = Object.freeze(['TRACTEUR', 'REMORQUE', 'CAMION']);
const VEHICLE_STATUSES = Object.freeze(['disponible', 'en_mission', 'maintenance']);
const DEFAULT_VEHICLE_STATUS = 'disponible';

// Année de mise en circulation : de 1950 au millésime de l'an prochain (heure de Douala).
const VEHICLE_YEAR_MIN = 1950;

function maxVehicleYear(now = new Date()) {
  const year = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Douala', year: 'numeric' }).format(now));
  return year + 1;
}

module.exports = { VEHICLE_TYPES, VEHICLE_STATUSES, DEFAULT_VEHICLE_STATUS, VEHICLE_YEAR_MIN, maxVehicleYear };
