// Valeurs des conteneurs : mêmes valeurs et même ordre que le backend
// (constants/containers.js) — un test le vérifie. L'ordre des types est celui
// des lignes de stats d'un booking.

export const CONTAINER_TYPE_OPTIONS = [
  { value: '40HC', label: '40HC' },
  { value: '40FT', label: '40FT' },
  { value: '20FT', label: '20FT' },
  { value: '10FT', label: '10FT' },
];

export const CONTAINER_STATE_OPTIONS = [
  { value: 'PLEIN', label: 'Plein' },
  { value: 'VIDE', label: 'Vide' },
];

export const CONTAINER_CATEGORY_OPTIONS = [
  { value: 'standard', label: 'Standard' },
  { value: 'reefer', label: 'Frigorifique (reefer)' },
  { value: 'open_top', label: 'Open top' },
  { value: 'flat_rack', label: 'Flat rack' },
  { value: 'conteneur_citerne', label: 'Citerne' },
];

// La base applique cette catégorie quand aucune n'est envoyée.
export const DEFAULT_CONTAINER_CATEGORY = 'standard';

// Cycle de vie d'un conteneur (même valeurs que le backend, constants/containers.js) :
// en_attente (arrivé sur le parc), en_cours (sorti, traitement non terminé), traite.
export const PROCESSING_STATUS_OPTIONS = [
  { value: 'en_attente', label: 'En attente' },
  { value: 'en_cours', label: 'En cours' },
  { value: 'traite', label: 'Traité' },
];

// Dernier mouvement : IN = arrivée sur le parc, OUT = sortie.
export const MOVEMENT_TYPE_LABELS = { IN: 'Arrivée sur le parc', OUT: 'Sortie' };

const values = (options) => options.map((option) => option.value);
const labels = (options) => Object.fromEntries(options.map((option) => [option.value, option.label]));

export const CONTAINER_TYPE_VALUES = values(CONTAINER_TYPE_OPTIONS);
export const CONTAINER_CATEGORY_VALUES = values(CONTAINER_CATEGORY_OPTIONS);

export const CONTAINER_STATE_LABELS = labels(CONTAINER_STATE_OPTIONS);
export const CONTAINER_CATEGORY_LABELS = labels(CONTAINER_CATEGORY_OPTIONS);

// Badges (StatusBadge colorMap / labelMap). Texte 700 sur fond 50 : contraste ≥ 4,5:1.
export const CONTAINER_CATEGORY_COLORS = {
  standard: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  reefer: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  open_top: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  flat_rack: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  conteneur_citerne: 'bg-teal-50 text-teal-700 ring-teal-600/20',
};

export const PROCESSING_STATUS_COLORS = {
  en_attente: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  en_cours: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  traite: 'bg-green-50 text-green-700 ring-green-600/20',
};

export const PROCESSING_STATUS_LABELS = labels(PROCESSING_STATUS_OPTIONS);

/**
 * Historique d'un conteneur au-delà de son arrivée : les mouvements de rang supérieur à 1 (une
 * sortie, même annulée, un retour). C'est lui qui interdit la suppression ; l'arrivée seule part
 * avec le conteneur. Sans rang (donnée ancienne), le mouvement compte : le serveur reste juge.
 * @param {{ seq?: number }[]} [movements]
 */
export const historyBeyondArrival = (movements = []) => movements.filter((movement) => (movement.seq ?? 2) > 1);

/**
 * Date d'arrivée d'un conteneur : sa colonne, sinon celle de son mouvement IN d'arrivée (conteneurs
 * enregistrés avant que l'arrivée soit un mouvement, dont la date n'était pas renseignée).
 * @returns {string|null} date ISO
 */
export function arrivalOf(container, movements = container?.movements ?? []) {
  if (container?.arrival_datetime) return container.arrival_datetime;
  const arrival = movements.find((movement) => movement.movement_type === 'IN' && movement.seq === 1 && !movement.cancelled_at);
  return arrival?.movement_datetime ?? null;
}

/**
 * Statut d'un conteneur, pour StatusBadge. Le serveur l'envoie (`status`) ; à défaut (cache ou
 * données plus anciennes), il se déduit de l'indicateur de traitement.
 */
export const processingStatus = (container) => container.status ?? (container.is_processed ? 'traite' : 'en_attente');
