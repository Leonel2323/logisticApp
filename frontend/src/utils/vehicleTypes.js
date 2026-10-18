// Valeurs des véhicules : mêmes valeurs et même ordre que le backend
// (constants/vehicles.js) — un test le vérifie.

// Types que l'on peut créer ou choisir : l'ensemble tracteur + semi-remorque (deux
// immatriculations) et le camion porteur (une seule).
export const TRACTOR_SEMI_TYPE = 'TRACTEUR_SEMI';
export const PORTEUR_TYPE = 'PORTEUR';
export const VEHICLE_TYPE_OPTIONS = [
  { value: TRACTOR_SEMI_TYPE, label: 'Tracteur + semi-remorque' },
  { value: PORTEUR_TYPE, label: 'Camion porteur' },
];

// Ancien type « remorque seule » : véhicules existants à rattacher à leur tracteur ; jamais
// créé, choisi ni affecté à une mission. Il reste filtrable dans la liste.
export const LEGACY_TRAILER_TYPE = 'REMORQUE';
export const LEGACY_TRAILER_OPTION = { value: LEGACY_TRAILER_TYPE, label: 'Remorque (ancien type)' };

// Le camion porteur ne transporte que des conteneurs de 20 pieds au plus.
export const PORTEUR_CONTAINER_TYPES = ['20FT', '10FT'];

export const VEHICLE_STATUS_OPTIONS = [
  { value: 'disponible', label: 'Disponible' },
  { value: 'en_mission', label: 'En mission' },
  { value: 'maintenance', label: 'En maintenance' },
];

// Statut d'un véhicule créé ; il suit ensuite les missions et la maintenance (jamais saisi).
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
export const VEHICLE_TYPE_LABELS = labels([...VEHICLE_TYPE_OPTIONS, LEGACY_TRAILER_OPTION]);

/** Type dans une phrase déjà entre parenthèses : « Remorque, ancien type » plutôt que « Remorque (ancien type) ». */
export function vehicleTypeText(type) {
  return (VEHICLE_TYPE_LABELS[type] ?? type).replace(/ \((.+)\)$/, ', $1');
}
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

// État d'une mission (serveur : en_cours, terminee, annulee — l'annulation prime).
export const MISSION_STATUS_LABELS = {
  en_cours: 'En cours',
  terminee: 'Terminée',
  annulee: 'Annulée',
};

export const MISSION_STATUS_COLORS = {
  en_cours: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  terminee: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  annulee: 'bg-amber-50 text-amber-800 ring-amber-600/20',
};

/**
 * Raison pour laquelle ce véhicule ne peut pas transporter ce conteneur maintenant (le serveur
 * refusera : 409), en quelques mots pour une liste de choix ; null s'il convient.
 * @param {{ type: string, status: string }} vehicle
 * @param {string} [containerType] - 20FT, 40FT, 40HC…
 */
export function missionRefusal(vehicle, containerType) {
  if (vehicle.type === LEGACY_TRAILER_TYPE) return 'Remorque seule (ancien type) : choisissez le tracteur qui la tire';
  if (vehicle.type === PORTEUR_TYPE && containerType && !PORTEUR_CONTAINER_TYPES.includes(containerType)) {
    return `Camion porteur : conteneurs de 20 pieds au plus (celui-ci est un ${containerType})`;
  }
  if (vehicle.status === 'maintenance') return 'En maintenance';
  if (vehicle.status === 'en_mission') return 'Déjà en mission';
  return null;
}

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
