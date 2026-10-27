// Source unique des valeurs de chauffeur (modèle, validation Joi, stats, alertes).
// Doit rester aligné sur les contraintes en base (migration 20261018000001) : un test le vérifie.
const DRIVER_STATUSES = Object.freeze(['actif', 'inactif']);
const DEFAULT_DRIVER_STATUS = 'actif';
const PERMIT_CATEGORIES = Object.freeze(['A', 'B', 'C', 'D', 'E']);

// Stocké : majuscules, chiffres, « / » et « - », de 3 à 50 caractères (cf. normalizePermitNumber).
const PERMIT_NUMBER_PATTERN = /^[A-Z0-9][A-Z0-9/-]{2,49}$/;

// Un permis qui expire dans ce délai déclenche l'alerte ; au-delà de EXPIRY_MAX_YEARS
// une date est une faute de frappe (2207 pour 2027).
const EXPIRY_WARNING_DAYS = 30;
const EXPIRY_ALERT_MAX_DAYS = 365;
const EXPIRY_MAX_YEARS = 20;

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Jour civil à Douala (UTC+1, sans heure d'été) au format AAAA-MM-JJ. */
function doualaToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Douala', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

const toUtcMs = (date) => {
  const [, year, month, day] = date.match(DATE_PATTERN);
  return Date.UTC(Number(year), Number(month) - 1, Number(day));
};

function addDays(date, days) {
  return new Date(toUtcMs(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Nombre de jours entre deux dates AAAA-MM-JJ (positif si `to` est après `from`). */
const daysBetween = (from, to) => Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);

/** AAAA-MM-JJ qui existe au calendrier (pas de 29 février 2027). */
function isRealDate(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  return new Date(toUtcMs(value)).toISOString().slice(0, 10) === value;
}

/**
 * État du permis à la date `today` : none (pas de date), expired (échu hier ou avant),
 * expiring (aujourd'hui compris jusqu'à 30 jours), valid.
 */
function permitStatus(expiry, today = doualaToday()) {
  if (!expiry) return { permit_status: 'none', permit_days_left: null };
  const daysLeft = daysBetween(today, expiry);
  if (daysLeft < 0) return { permit_status: 'expired', permit_days_left: daysLeft };
  return { permit_status: daysLeft <= EXPIRY_WARNING_DAYS ? 'expiring' : 'valid', permit_days_left: daysLeft };
}

// Motifs d'une mise hors service, choisis par un responsable (migration 20261029000001). « Permis
// expiré » n'en fait pas partie : il est constaté automatiquement dès le lendemain de l'échéance et
// levé dès que le permis est renouvelé (rien n'est écrit en base).
const DRIVER_STATUS_REASONS = Object.freeze(['conge', 'suspension', 'mise_a_pied', 'indisponibilite', 'accident', 'autre']);
const AUTO_STATUS_REASON = 'permis_expire';
// « Autre » se précise toujours ; pour les autres motifs, la précision est facultative.
const REASONS_REQUIRING_NOTE = Object.freeze(['autre']);
const STATUS_NOTE_MIN = 3;
const STATUS_NOTE_MAX = 500;
// Retour prévu (facultatif) : au plus deux ans, au-delà c'est une faute de frappe.
const RETURN_MAX_DAYS = 730;

/**
 * Statut réel d'un chauffeur : celui qu'a posé un responsable, ou « inactif » automatiquement quand son
 * permis a expiré (le jour de l'échéance compte encore). Le motif choisi prime sur l'automatique.
 */
function effectiveStatus(driver, today = doualaToday()) {
  if (driver.status === 'inactif') return { status: 'inactif', status_reason: driver.status_reason ?? null, status_auto: false };
  if (driver.permit_expiry && driver.permit_expiry < today) return { status: 'inactif', status_reason: AUTO_STATUS_REASON, status_auto: true };
  return { status: 'actif', status_reason: null, status_auto: false };
}

// Catégorie de permis exigée par type de véhicule. Une seule catégorie est enregistrée par chauffeur :
// la plus élevée de son permis (progression B → C → D → E). Camion porteur (plus de 3,5 t) : C au
// moins ; tracteur + semi-remorque (ensemble articulé) : E.
const VEHICLE_PERMIT_CATEGORIES = Object.freeze({
  TRACTEUR_SEMI: Object.freeze(['E']),
  PORTEUR: Object.freeze(['C', 'D', 'E']),
});

/** Le permis de cette catégorie permet-il de conduire ce type de véhicule ? (type non conduit : oui) */
function permitFitsVehicle(category, vehicleType) {
  const required = VEHICLE_PERMIT_CATEGORIES[vehicleType];
  return !required || required.includes(category);
}

module.exports = {
  DRIVER_STATUS_REASONS,
  AUTO_STATUS_REASON,
  REASONS_REQUIRING_NOTE,
  STATUS_NOTE_MIN,
  STATUS_NOTE_MAX,
  RETURN_MAX_DAYS,
  VEHICLE_PERMIT_CATEGORIES,
  effectiveStatus,
  permitFitsVehicle,
  DRIVER_STATUSES,
  DEFAULT_DRIVER_STATUS,
  PERMIT_CATEGORIES,
  PERMIT_NUMBER_PATTERN,
  EXPIRY_WARNING_DAYS,
  EXPIRY_ALERT_MAX_DAYS,
  EXPIRY_MAX_YEARS,
  doualaToday,
  addDays,
  daysBetween,
  isRealDate,
  permitStatus,
};
