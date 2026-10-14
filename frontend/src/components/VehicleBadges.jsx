import { Link } from 'react-router-dom';
import StatusBadge from './StatusBadge';
import { TruckIcon } from './icons';
import { VEHICLE_STATUS_COLORS, VEHICLE_STATUS_DOTS, VEHICLE_STATUS_LABELS, VEHICLE_TYPE_LABELS } from '../utils/vehicleTypes';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

// Libellés de StatusBadge précédés d'une pastille : la couleur n'est jamais seule à porter le sens.
const STATUS_LABELS = Object.fromEntries(
  Object.entries(VEHICLE_STATUS_LABELS).map(([status, label]) => [
    status,
    <span key={status} className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={`h-1.5 w-1.5 rounded-full ${VEHICLE_STATUS_DOTS[status]}`} aria-hidden="true" />
      {label}
    </span>,
  ])
);

export function VehicleStatusBadge({ status }) {
  return <StatusBadge status={status} colorMap={VEHICLE_STATUS_COLORS} labelMap={STATUS_LABELS} />;
}

/** Type (Tracteur, Remorque, Camion) : étiquette neutre, le statut garde la couleur. */
export function VehicleTypeBadge({ type }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-500/20">
      <TruckIcon className="h-3.5 w-3.5 text-slate-500" />
      {VEHICLE_TYPE_LABELS[type] ?? type}
    </span>
  );
}

/** Immatriculation : lien vers la fiche, à chasse fixe comme les codes. */
export function PlateLink({ vehicle, state, className = '' }) {
  return (
    <Link
      to={`/vehicles/${vehicle.id}`}
      state={state}
      className={`inline-flex min-h-6 items-center rounded font-mono font-semibold tracking-wide text-slate-900 hover:text-slate-700 hover:underline ${FOCUS_RING} ${className}`}
    >
      {vehicle.plate_number}
    </Link>
  );
}
