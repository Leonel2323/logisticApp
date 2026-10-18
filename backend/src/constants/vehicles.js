// Source unique des valeurs de véhicule (modèle, validation Joi, stats, import Excel, seed).
// Doit rester aligné sur les contraintes en base (vehicles_type_check, vehicles_status_check,
// vehicles_year_check, migration 20261023000001) : un test le vérifie.

// Types que l'on peut créer ou choisir : l'ensemble tracteur + semi-remorque (deux
// immatriculations) et le camion porteur (une seule).
const VEHICLE_TYPES = Object.freeze(['TRACTEUR_SEMI', 'PORTEUR']);
// Ancien type « remorque seule » : admis en base pour les véhicules existants, à rattacher à un
// tracteur ; jamais créé, choisi ni affecté à une mission.
const LEGACY_TRAILER_TYPE = 'REMORQUE';
const ALL_VEHICLE_TYPES = Object.freeze([...VEHICLE_TYPES, LEGACY_TRAILER_TYPE]);
// Le seul type à deux immatriculations.
const TRACTOR_SEMI_TYPE = 'TRACTEUR_SEMI';
// Le camion porteur ne transporte que des conteneurs de 20 pieds au plus.
const PORTEUR_TYPE = 'PORTEUR';
const PORTEUR_CONTAINER_TYPES = Object.freeze(['20FT', '10FT']);

const VEHICLE_STATUSES = Object.freeze(['disponible', 'en_mission', 'maintenance']);
const DEFAULT_VEHICLE_STATUS = 'disponible';

// Année de mise en circulation : de 1950 au millésime de l'an prochain (heure de Douala).
const VEHICLE_YEAR_MIN = 1950;

function maxVehicleYear(now = new Date()) {
  const year = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Douala', year: 'numeric' }).format(now));
  return year + 1;
}

module.exports = {
  VEHICLE_TYPES,
  LEGACY_TRAILER_TYPE,
  ALL_VEHICLE_TYPES,
  TRACTOR_SEMI_TYPE,
  PORTEUR_TYPE,
  PORTEUR_CONTAINER_TYPES,
  VEHICLE_STATUSES,
  DEFAULT_VEHICLE_STATUS,
  VEHICLE_YEAR_MIN,
  maxVehicleYear,
};
