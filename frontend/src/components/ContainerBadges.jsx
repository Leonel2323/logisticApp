import OriginLink from './OriginLink';
import StatusBadge from './StatusBadge';
import {
  CONTAINER_CATEGORY_COLORS,
  CONTAINER_CATEGORY_LABELS,
  CONTAINER_STATE_LABELS,
  PROCESSING_STATUS_COLORS,
  PROCESSING_STATUS_LABELS,
  processingStatus,
} from '../utils/containerTypes';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

/** Type (40HC, 20FT…) : étiquette à chasse fixe, comme les codes. */
export function ContainerTypeTag({ type }) {
  return (
    <span className="inline-flex rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-semibold tracking-wide text-white">
      {type}
    </span>
  );
}

/** État (Plein / Vide) : pastille pleine ou creuse, et toujours le libellé. */
export function ContainerStateLabel({ state }) {
  const full = state === 'PLEIN';
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
      <span
        className={`h-2 w-2 rounded-full ${full ? 'bg-slate-700' : 'border border-slate-500 bg-white'}`}
        aria-hidden="true"
      />
      {CONTAINER_STATE_LABELS[state] ?? state}
    </span>
  );
}

export function ContainerCategoryBadge({ category }) {
  if (!category) return null;
  return <StatusBadge status={category} colorMap={CONTAINER_CATEGORY_COLORS} labelMap={CONTAINER_CATEGORY_LABELS} />;
}

export function ProcessingBadge({ container }) {
  return <StatusBadge status={processingStatus(container)} colorMap={PROCESSING_STATUS_COLORS} labelMap={PROCESSING_STATUS_LABELS} />;
}

/**
 * Booking d'un conteneur : lien vers sa fiche, ou son numéro marqué « supprimé »
 * (sa fiche n'existe plus, le numéro reste utile pour l'historique).
 */
export function BookingRef({ id, number, deleted, className = '' }) {
  if (!number) return <span className="text-slate-500">—</span>;
  if (deleted) {
    return (
      <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
        <span className="font-mono text-sm text-slate-700">{number}</span>
        <span className="rounded bg-red-50 px-1.5 py-0.5 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-600/20">supprimé</span>
      </span>
    );
  }
  return (
    <OriginLink
      to={`/bookings/${id}`}
      className={`inline-flex min-h-6 items-center rounded font-mono text-sm font-medium text-slate-900 hover:underline ${FOCUS_RING} ${className}`}
    >
      {number}
    </OriginLink>
  );
}
