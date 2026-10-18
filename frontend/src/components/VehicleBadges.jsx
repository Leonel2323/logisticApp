import { Fragment } from 'react';
import OriginLink from './OriginLink';
import StatusBadge from './StatusBadge';
import { TruckIcon } from './icons';
import {
  MISSION_STATUS_COLORS,
  MISSION_STATUS_LABELS,
  VEHICLE_STATUS_COLORS,
  VEHICLE_STATUS_DOTS,
  VEHICLE_STATUS_LABELS,
  LEGACY_TRAILER_TYPE,
  TRACTOR_SEMI_TYPE,
  VEHICLE_TYPE_LABELS,
} from '../utils/vehicleTypes';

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

/** État d'une mission : En cours, Terminée, Annulée. */
export function MissionStatusBadge({ status }) {
  return <StatusBadge status={status} colorMap={MISSION_STATUS_COLORS} labelMap={MISSION_STATUS_LABELS} />;
}

/** Type (Tracteur + semi-remorque, Camion porteur, ancienne remorque) : étiquette neutre, le statut garde la couleur. */
export function VehicleTypeBadge({ type, wrap = false }) {
  // Ancienne remorque : ton ambré, elle attend d'être rattachée à son tracteur.
  const legacy = type === LEGACY_TRAILER_TYPE;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
        // Colonne étroite d'un tableau : « Tracteur + semi-remorque » passe sur deux lignes.
        wrap ? 'max-w-[8rem] whitespace-normal leading-tight' : 'whitespace-nowrap'
      } ${
        legacy ? 'bg-amber-50 text-amber-800 ring-amber-600/20' : 'bg-slate-100 text-slate-700 ring-slate-500/20'
      }`}
    >
      <TruckIcon className={`h-3.5 w-3.5 shrink-0 ${legacy ? 'text-amber-700' : 'text-slate-500'}`} />
      {/* Chaque mot composé reste entier : un retour à la ligne se fait entre les mots. */}
      <span>
        {String(VEHICLE_TYPE_LABELS[type] ?? type)
          .split(' ')
          .map((word, index) => (
            <Fragment key={index}>
              {index > 0 && ' '}
              <span className="whitespace-nowrap">{word}</span>
            </Fragment>
          ))}
      </span>
    </span>
  );
}

/** Immatriculation de la semi-remorque d'un tracteur (rien pour un autre type). */
export function TrailerPlate({ vehicle, className = 'text-xs' }) {
  if (vehicle.type !== TRACTOR_SEMI_TYPE) return null;
  return (
    <span className={`block text-slate-600 ${className}`}>
      Semi-remorque{' '}
      {vehicle.trailer_plate_number ? (
        <span className="break-all font-mono font-medium text-slate-800">{vehicle.trailer_plate_number}</span>
      ) : (
        <span className="text-amber-800">non renseignée</span>
      )}
    </span>
  );
}

/** Immatriculation : lien vers la fiche, à chasse fixe comme les codes. */
export function PlateLink({ vehicle, state, className = '' }) {
  return (
    <OriginLink
      to={`/vehicles/${vehicle.id}`}
      state={state}
      className={`inline-flex min-h-6 items-center rounded font-mono font-semibold tracking-wide text-slate-900 hover:text-slate-700 hover:underline ${FOCUS_RING} ${className}`}
    >
      {vehicle.plate_number}
    </OriginLink>
  );
}
