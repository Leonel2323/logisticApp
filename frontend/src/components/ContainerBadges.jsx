import OriginLink from './OriginLink';
import StatusBadge from './StatusBadge';
import { ArrowInIcon, ArrowOutIcon } from './icons';
import {
  CONTAINER_CATEGORY_COLORS,
  CONTAINER_CATEGORY_LABELS,
  CONTAINER_STATE_LABELS,
  MOVEMENT_TYPE_LABELS,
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

// IN : vert (arrivée) ; OUT : bleu ciel (sortie). Texte 700 sur fond 50 : contraste ≥ 4,5:1.
const MOVEMENT_STYLES = {
  IN: { classes: 'bg-green-50 text-green-700 ring-green-600/20', Icon: ArrowInIcon },
  OUT: { classes: 'bg-sky-50 text-sky-700 ring-sky-600/20', Icon: ArrowOutIcon },
};

/**
 * Dernier mouvement d'un conteneur (« IN » ou « OUT »), avec sa date. Le sens est écrit en toutes
 * lettres pour les lecteurs d'écran (« Dernier mouvement : arrivée sur le parc »), jamais par la
 * couleur seule.
 * @param {Object} props
 * @param {'IN'|'OUT'|null|undefined} props.type
 * @param {string|null} [props.at] - date ISO du mouvement
 * @param {(value: string) => string} [props.formatDate]
 * @param {boolean} [props.showDate=true]
 */
export function MovementBadge({ type, at, formatDate, showDate = true }) {
  const style = MOVEMENT_STYLES[type];
  if (!style) return <span className="text-slate-500">—</span>;
  const { classes, Icon } = style;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${classes}`} title={MOVEMENT_TYPE_LABELS[type]}>
        <Icon className="h-3.5 w-3.5" />
        <span aria-hidden="true">{type}</span>
        <span className="sr-only">Dernier mouvement : {MOVEMENT_TYPE_LABELS[type].toLowerCase()}</span>
      </span>
      {showDate && at && formatDate && (
        <time dateTime={at} className="text-xs tabular-nums text-slate-600">
          {formatDate(at)}
        </time>
      )}
    </span>
  );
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
