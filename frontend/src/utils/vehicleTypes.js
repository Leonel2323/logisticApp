// Valeurs des véhicules : mêmes valeurs et même ordre que le backend
// (constants/vehicles.js) — un test le vérifie.

export const VEHICLE_TYPE_OPTIONS = [
  { value: 'TRACTEUR', label: 'Tracteur' },
  { value: 'REMORQUE', label: 'Remorque' },
  { value: 'CAMION', label: 'Camion' },
];

export const VEHICLE_STATUS_OPTIONS = [
  { value: 'disponible', label: 'Disponible' },
  { value: 'en_mission', label: 'En mission' },
  { value: 'maintenance', label: 'En maintenance' },
];

// La base applique ce statut quand aucun n'est envoyé.
export const DEFAULT_VEHICLE_STATUS = 'disponible';

// Année de mise en circulation : de 1950 au millésime de l'an prochain (heure de Douala),
// comme le serveur.
export const VEHICLE_YEAR_MIN = 1950;

export function maxVehicleYear(now = new Date()) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Douala', year: 'numeric' }).format(now)) + 1;
}

const values = (options) => options.map((option) => option.value);
const labels = (options) => Object.fromEntries(options.map((option) => [option.value, option.label]));

export const VEHICLE_TYPE_VALUES = values(VEHICLE_TYPE_OPTIONS);
export const VEHICLE_STATUS_VALUES = values(VEHICLE_STATUS_OPTIONS);
export const VEHICLE_TYPE_LABELS = labels(VEHICLE_TYPE_OPTIONS);
export const VEHICLE_STATUS_LABELS = labels(VEHICLE_STATUS_OPTIONS);

// Badges (StatusBadge colorMap). Texte 700/800 sur fond 50 : contraste ≥ 4,5:1 ; le libellé
// accompagne toujours la couleur.
export const VEHICLE_STATUS_COLORS = {
  disponible: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  en_mission: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  maintenance: 'bg-amber-50 text-amber-800 ring-amber-600/20',
};

// Pastille de couleur devant le libellé du statut (décorative).
export const VEHICLE_STATUS_DOTS = {
  disponible: 'bg-emerald-500',
  en_mission: 'bg-blue-500',
  maintenance: 'bg-amber-500',
};

const MILEAGE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

/**
 * « 250 000 km » : espace fine insécable des milliers (fr-FR) et espace insécable avant
 * l'unité (jamais seule en début de ligne) ; null si le kilométrage est inconnu.
 */
export function formatMileage(value) {
  if (value === null || value === undefined || value === '') return null;
  return `${MILEAGE.format(Number(value))}\u00a0km`;
}

/** « Mercedes Actros », « Volvo », ou null sans marque ni modèle. */
export function vehicleLabel({ brand, model }) {
  return [brand, model].filter((part) => typeof part === 'string' && part.trim()).join(' ') || null;
}
