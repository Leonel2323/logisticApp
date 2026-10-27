import OriginLink from './OriginLink';
import StatusBadge from './StatusBadge';
import { AlertIcon, CheckCircleIcon, ClockIcon, ShieldIcon, UserXIcon } from './icons';
import { AUTO_STATUS_REASON, DRIVER_STATUS_COLORS, DRIVER_STATUS_DOTS, DRIVER_STATUS_LABELS, driverFullName, statusReasonLabel } from '../utils/driverTypes';
import { permitBadge, permitValidity } from '../utils/driverPermit';
import { initials } from '../utils/initials';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

// Libellés de StatusBadge précédés d'une pastille : la couleur n'est jamais seule à porter le sens.
const STATUS_LABELS = Object.fromEntries(
  Object.entries(DRIVER_STATUS_LABELS).map(([status, label]) => [
    status,
    <span key={status} className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={`h-1.5 w-1.5 rounded-full ${DRIVER_STATUS_DOTS[status]}`} aria-hidden="true" />
      {label}
    </span>,
  ])
);

export function DriverStatusBadge({ status }) {
  return <StatusBadge status={status} colorMap={DRIVER_STATUS_COLORS} labelMap={STATUS_LABELS} />;
}

/**
 * Motif d'un chauffeur hors service, sous son statut : « Congé », « Mise à pied »… Le permis expiré
 * (automatique, à renouveler) est en rouge ; les autres motifs restent neutres. Rien pour un chauffeur en service.
 */
export function DriverReasonTag({ driver }) {
  const label = statusReasonLabel(driver);
  if (!label) return null;
  const auto = driver.status_reason === AUTO_STATUS_REASON;
  const Icon = auto ? AlertIcon : UserXIcon;
  return (
    <span data-reason={driver.status_reason} className={`inline-flex items-center gap-1 text-xs font-medium ${auto ? 'text-red-700' : 'text-slate-600'}`}>
      <Icon className="h-3.5 w-3.5" />
      <span className="sr-only">Motif : </span>
      <span>{label}</span>
    </span>
  );
}

// Texte 700/800 sur fond 50 : contraste ≥ 4,5:1. Vert au-delà de 30 jours, orange jusqu'à
// l'échéance, rouge une fois échu ; icône et libellé doublent toujours la couleur.
const PERMIT_TONES = {
  valid: { classes: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20', icon: CheckCircleIcon },
  soon: { classes: 'bg-amber-50 text-amber-800 ring-amber-600/20', icon: ClockIcon },
  expired: { classes: 'bg-red-50 text-red-700 ring-red-600/20', icon: AlertIcon },
  none: { classes: 'bg-slate-100 text-slate-600 ring-slate-500/20', icon: ShieldIcon },
};

/**
 * État du permis d'un chauffeur : « Valide », « Dans 16 j », « Expiré » (ou « Non renseigné »).
 * Le libellé complet (« Expire le 30/10/2026 (dans 16 jours) ») est en infobulle ; les lecteurs
 * d'écran lisent « Permis : … » pour que l'étiquette courte garde son sens.
 * @param {{ expiry: string|null, today?: string }} props
 */
export function PermitBadge({ expiry, today }) {
  const badge = permitBadge(expiry, today);
  const { classes, icon: Icon } = PERMIT_TONES[badge.state];
  const detail = permitValidity(expiry, today)?.label;
  return (
    <span
      title={detail}
      data-state={badge.state}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${classes}`}
    >
      <Icon className="h-3.5 w-3.5" />
      <span className="sr-only">Permis : </span>
      {badge.label}
    </span>
  );
}

/** Catégorie du permis (A à E) : étiquette neutre, l'état du permis garde la couleur. */
export function CategoryTag({ category }) {
  if (!category) return <span className="text-slate-500">—</span>;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-500/20">
      <ShieldIcon className="h-3.5 w-3.5 text-slate-500" />
      <span className="sr-only">Catégorie </span>
      {category}
    </span>
  );
}

/** Pastille d'initiales : l'avatar d'un chauffeur (décoratif, le nom est toujours écrit à côté). */
export function DriverAvatar({ driver, size = 'md' }) {
  const sizes = { sm: 'h-9 w-9 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-14 w-14 text-lg' };
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-slate-900 font-semibold text-white ${sizes[size]}`}
      aria-hidden="true"
    >
      {initials(driverFullName(driver))}
    </span>
  );
}

/** Nom complet : lien vers la fiche du chauffeur. */
export function DriverLink({ driver, state, className = '' }) {
  return (
    <OriginLink
      to={`/drivers/${driver.id}`}
      state={state}
      className={`inline-flex min-h-6 items-center rounded font-semibold text-slate-900 hover:text-slate-700 hover:underline ${FOCUS_RING} ${className}`}
    >
      {driverFullName(driver)}
    </OriginLink>
  );
}
