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

const values = (options) => options.map((option) => option.value);
const labels = (options) => Object.fromEntries(options.map((option) => [option.value, option.label]));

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
