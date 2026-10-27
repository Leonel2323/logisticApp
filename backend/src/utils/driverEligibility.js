const { doualaToday, effectiveStatus, permitFitsVehicle, VEHICLE_PERMIT_CATEGORIES } = require('../constants/drivers');
const { fullName } = require('./pagination');

// Qui peut conduire quoi : une seule règle pour l'affectation (depuis le chauffeur ou le véhicule) et
// pour la sortie d'un conteneur. Messages en français ; locales/en.js les traduit.

const REASON_LABELS = Object.freeze({
  conge: 'Congé',
  suspension: 'Suspension',
  mise_a_pied: 'Mise à pied',
  indisponibilite: 'Indisponibilité temporaire',
  accident: 'Accident',
  autre: 'Autre motif',
  permis_expire: 'Permis expiré',
});

const VEHICLE_TYPE_PHRASES = Object.freeze({
  TRACTEUR_SEMI: 'un tracteur + semi-remorque',
  PORTEUR: 'un camion porteur',
});

const frDate = (date) => date.split('-').reverse().join('/');
const listing = (values) => (values.length > 1 ? `${values.slice(0, -1).join(', ')} ou ${values[values.length - 1]}` : values[0]);

function statusRefusal(driver, name, { context, today }) {
  const { status, status_reason: reason, status_auto: auto } = effectiveStatus(driver, today);
  if (status === 'actif') return null;
  if (auto) return `Le permis de ${name} a expiré le ${frDate(driver.permit_expiry)} : ce chauffeur est hors service jusqu'au renouvellement du permis.`;
  const label = REASON_LABELS[reason] ?? REASON_LABELS.autre;
  return context === 'exit'
    ? `Le chauffeur ${name} est hors service (${label}) : choisissez un chauffeur en service.`
    : `${name} est hors service (${label}) : remettez-le en service avant de lui affecter un véhicule.`;
}

function permitRefusal(driver, name, vehicleType) {
  if (permitFitsVehicle(driver.permit_category, vehicleType)) return null;
  const phrase = VEHICLE_TYPE_PHRASES[vehicleType];
  if (!driver.permit_category) {
    return `La catégorie du permis de ${name} n'est pas renseignée : complétez sa fiche avant de lui confier ${phrase}.`;
  }
  return (
    `Le permis de ${name} (catégorie ${driver.permit_category}) ne permet pas de conduire ${phrase} : ` +
    `catégorie ${listing(VEHICLE_PERMIT_CATEGORIES[vehicleType])} exigée.`
  );
}

/**
 * Raison pour laquelle ce chauffeur ne peut pas conduire (ce véhicule), ou null.
 * @param {Object} driver - ligne `drivers` (statut enregistré, motif, permis)
 * @param {Object} [options]
 * @param {string} [options.vehicleType] - type du véhicule à conduire ; sans lui, seul le statut compte
 * @param {'assign'|'exit'} [options.context='assign'] - formulation du refus
 * @param {'permit'} [options.only] - ne contrôler que la catégorie (chauffeur déjà sur le véhicule)
 * @param {string} [options.today] - jour de Douala (AAAA-MM-JJ)
 */
function drivingRefusal(driver, { vehicleType = null, context = 'assign', only = null, today = doualaToday() } = {}) {
  const name = fullName(driver.first_name, driver.last_name);
  if (only !== 'permit') {
    const refused = statusRefusal(driver, name, { context, today });
    if (refused) return refused;
  }
  return vehicleType ? permitRefusal(driver, name, vehicleType) : null;
}

module.exports = { drivingRefusal, REASON_LABELS, VEHICLE_TYPE_PHRASES };
