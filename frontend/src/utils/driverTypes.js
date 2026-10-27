// Valeurs des chauffeurs : mêmes valeurs et même ordre que le backend
// (constants/drivers.js) — un test le vérifie.

export const DRIVER_STATUS_OPTIONS = [
  { value: 'actif', label: 'Actif' },
  { value: 'inactif', label: 'Inactif' },
];

// La base applique ce statut quand aucun n'est envoyé.
export const DEFAULT_DRIVER_STATUS = 'actif';

export const PERMIT_CATEGORY_OPTIONS = ['A', 'B', 'C', 'D', 'E'].map((value) => ({ value, label: `Catégorie ${value}` }));

// Filtres rapides par état du permis (cartes d'indicateurs) : un seul est actif à la fois.
export const PERMIT_FILTER_VALUES = ['expired', 'expiring'];

// Un permis se saisit avec une échéance dans les 20 ans (au-delà : faute de frappe, comme le serveur).
export const PERMIT_MAX_YEARS = 20;

// Motifs d'une mise hors service, choisis par un responsable. « Permis expiré » n'en fait pas partie :
// le serveur le constate seul dès le lendemain de l'échéance, et le lève au renouvellement.
export const DRIVER_STATUS_REASON_OPTIONS = [
  { value: 'conge', label: 'Congé', description: 'Congé annuel, maladie ou maternité.' },
  { value: 'suspension', label: 'Suspension', description: 'Permis ou autorisation de conduire suspendu.' },
  { value: 'mise_a_pied', label: 'Mise à pied', description: 'Sanction disciplinaire : arrêt temporaire.' },
  { value: 'indisponibilite', label: 'Indisponibilité temporaire', description: 'Absence ponctuelle, formation, raison personnelle.' },
  { value: 'accident', label: 'Accident', description: 'Arrêt après un accident : soins, expertise ou enquête.' },
  { value: 'autre', label: 'Autre motif', description: 'À préciser dans le champ ci-dessous.' },
];
export const AUTO_STATUS_REASON = 'permis_expire';
// « Autre » se précise toujours ; ailleurs la précision est facultative (mêmes bornes que le serveur).
export const REASONS_REQUIRING_NOTE = ['autre'];
export const STATUS_NOTE_MIN = 3;
export const STATUS_NOTE_MAX = 500;
// Retour prévu : deux ans au plus.
export const RETURN_MAX_DAYS = 730;

const values = (options) => options.map((option) => option.value);
const labels = (options) => Object.fromEntries(options.map((option) => [option.value, option.label]));

export const DRIVER_STATUS_REASON_VALUES = values(DRIVER_STATUS_REASON_OPTIONS);
export const DRIVER_STATUS_REASON_LABELS = { ...labels(DRIVER_STATUS_REASON_OPTIONS), [AUTO_STATUS_REASON]: 'Permis expiré' };
// Filtre de la liste : tous les motifs réels, l'automatique compris.
export const REASON_FILTER_OPTIONS = [
  ...DRIVER_STATUS_REASON_OPTIONS.map(({ value, label }) => ({ value, label })),
  { value: AUTO_STATUS_REASON, label: DRIVER_STATUS_REASON_LABELS[AUTO_STATUS_REASON] },
];

/** Motif d'un chauffeur hors service (« Congé », « Permis expiré »), sinon null. */
export function statusReasonLabel(driver) {
  if (driver?.status !== 'inactif' || !driver.status_reason) return null;
  return DRIVER_STATUS_REASON_LABELS[driver.status_reason] ?? null;
}

export const DRIVER_STATUS_VALUES = values(DRIVER_STATUS_OPTIONS);
export const PERMIT_CATEGORY_VALUES = values(PERMIT_CATEGORY_OPTIONS);
export const DRIVER_STATUS_LABELS = labels(DRIVER_STATUS_OPTIONS);

// Badges (StatusBadge colorMap). Texte 700/800 sur fond 50 : contraste ≥ 4,5:1 ; le libellé
// accompagne toujours la couleur.
export const DRIVER_STATUS_COLORS = {
  actif: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  inactif: 'bg-slate-100 text-slate-700 ring-slate-500/20',
};

// Pastille de couleur devant le libellé du statut (décorative).
export const DRIVER_STATUS_DOTS = {
  actif: 'bg-emerald-500',
  inactif: 'bg-slate-400',
};

/** « Jean Mbarga » à partir d'un chauffeur de l'API (nom complet fourni, sinon prénom + nom). */
export function driverFullName(driver) {
  return driver?.full_name || [driver?.first_name, driver?.last_name].filter(Boolean).join(' ');
}

/** Message de succès d'une création ; un permis qui expire bientôt est signalé tout de suite. */
export function driverCreatedMessage(driver) {
  const name = driverFullName(driver);
  const base = name ? `Chauffeur « ${name} » créé.` : 'Chauffeur créé.';
  if (driver?.permit_status !== 'expiring') return base;
  const days = driver.permit_days_left;
  return `${base} Attention : son permis expire ${days > 0 ? `dans ${days} jour${days > 1 ? 's' : ''}` : "aujourd'hui"}.`;
}
