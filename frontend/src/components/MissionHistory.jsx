import OriginLink from './OriginLink';
import Pagination from './Pagination';
import { BookingRef, ContainerTypeTag } from './ContainerBadges';
import { MissionStatusBadge } from './VehicleBadges';
import { ArrowInIcon, CheckIcon, ClockIcon, DocumentIcon, TruckIcon, UndoIcon, UserIcon } from './icons';
import { formatDateTime } from '../utils/date';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

export const MISSIONS_PER_PAGE = 10;

// Ordre de lecture : les plus récentes d'abord (défaut) ou l'ordre chronologique.
export const MISSION_ORDERS = [
  { value: 'desc', label: 'Plus récentes' },
  { value: 'asc', label: 'Chronologique' },
];

const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;

// Pastille de la chronologie selon l'état de la mission.
const TONES = {
  en_cours: { icon: TruckIcon, className: 'bg-blue-50 text-blue-700 ring-blue-200' },
  terminee: { icon: CheckIcon, className: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  annulee: { icon: UndoIcon, className: 'bg-slate-100 text-slate-500 ring-slate-200' },
  // Mouvement sans suivi de mission (historique d'un chauffeur).
  mouvement: { icon: ArrowInIcon, className: 'bg-green-50 text-green-700 ring-green-200' },
};

/**
 * Mission telle qu'affichée, quelle que soit sa source : une mission de véhicule (status,
 * started_at, ended_at) ou un mouvement de conteneur d'un chauffeur (movement_datetime,
 * is_cancelled), sans suivi de fin.
 */
function view(mission) {
  if (mission.status) return { ...mission, tracked: true };
  return {
    ...mission,
    tracked: false,
    status: mission.is_cancelled ? 'annulee' : 'mouvement',
    started_at: mission.movement_datetime,
    ended_at: null,
  };
}

/**
 * Historique des missions d'un véhicule ou d'un chauffeur, en chronologie paginée.
 * `perspective` dit de qui on parle : la mission nomme alors l'autre partie (le chauffeur d'un
 * véhicule, le véhicule d'un chauffeur). Avec `onOrderChange`, l'ordre de lecture se choisit.
 *
 * @param {Object} props
 * @param {import('@tanstack/react-query').UseQueryResult} props.query - { missions, pagination }
 * @param {number} props.page
 * @param {(page: number) => void} props.onPageChange
 * @param {'vehicle'|'driver'} props.perspective
 * @param {'desc'|'asc'} [props.order='desc']
 * @param {(order: 'desc'|'asc') => void} [props.onOrderChange]
 */
export default function MissionHistory({ query, page, onPageChange, perspective, order = 'desc', onOrderChange }) {
  const { data, isLoading, isFetching, isError, refetch } = query;
  const missions = (data?.missions ?? []).map(view);
  const pagination = data?.pagination ?? { page, limit: MISSIONS_PER_PAGE, total: 0 };
  const subject = perspective === 'driver' ? 'ce chauffeur' : 'ce véhicule';
  const unit = perspective === 'driver' ? 'mouvement' : 'mission';
  return (
    <section aria-labelledby="missions-title" className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="missions-title" className="text-base font-semibold text-slate-900">
            Historique des missions
          </h2>
          <p className="text-sm tabular-nums text-slate-500" aria-live="polite">
            {isLoading ? 'Chargement…' : pagination.total === 0 ? `Aucun${unit === 'mission' ? 'e mission' : ' mouvement'}` : plural(pagination.total, unit)}
          </p>
        </div>
        {onOrderChange && pagination.total > 1 && <OrderToggle order={order} onChange={onOrderChange} />}
      </div>
      {isError ? (
        <div role="alert" className="px-5 py-6 text-center text-sm text-red-700">
          Impossible de charger l&apos;historique.
          <button
            type="button"
            onClick={() => refetch()}
            className={`ml-2 min-h-11 cursor-pointer rounded font-medium underline underline-offset-2 sm:min-h-6 ${FOCUS_RING}`}
          >
            Réessayer
          </button>
        </div>
      ) : isLoading ? (
        <div role="status" aria-label="Chargement de l'historique" className="space-y-4 px-5 py-5">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex gap-4" aria-hidden="true">
              <div className="h-9 w-9 rounded-full bg-slate-200 motion-safe:animate-pulse" />
              <div className="flex-1 space-y-2 pt-1">
                <div className="h-4 w-2/3 rounded bg-slate-200 motion-safe:animate-pulse" />
                <div className="h-3 w-1/2 rounded bg-slate-100 motion-safe:animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : missions.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-10 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
            <ClockIcon className="h-5 w-5" />
          </span>
          <p className="mt-3 text-sm font-medium text-slate-700">Aucune mission pour l&apos;instant</p>
          <p className="mt-1 max-w-sm text-sm text-slate-500">Une mission est enregistrée quand un conteneur est traité avec {subject}.</p>
        </div>
      ) : (
        <div aria-busy={isFetching} className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : 'opacity-100'}`}>
          <ol aria-label="Missions" className="px-5 py-5">
            {missions.map((mission, index) => (
              <MissionItem key={mission.id} mission={mission} last={index === missions.length - 1} perspective={perspective} />
            ))}
          </ol>
          {pagination.total > MISSIONS_PER_PAGE && (
            <div className="border-t border-slate-100 px-4">
              <Pagination page={pagination.page} limit={pagination.limit} total={pagination.total} onPageChange={onPageChange} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** Choix de l'ordre de lecture : deux boutons bascule (aria-pressed), cibles de 44 px sur mobile. */
function OrderToggle({ order, onChange }) {
  return (
    <div role="group" aria-label="Ordre de l'historique" className="inline-flex self-start rounded-lg bg-slate-100 p-1 sm:self-auto">
      {MISSION_ORDERS.map((option) => {
        const active = order === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => !active && onChange(option.value)}
            className={`min-h-11 cursor-pointer rounded-md px-3 text-sm font-medium transition sm:min-h-8 ${FOCUS_RING} ${
              active ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function When({ label, value }) {
  return (
    <span className="whitespace-nowrap">
      {label} <time dateTime={value} className="tabular-nums text-slate-700">{formatDateTime(value)}</time>
    </span>
  );
}

function MissionItem({ mission, last, perspective }) {
  const cancelled = mission.status === 'annulee';
  const tone = TONES[mission.status] ?? TONES.mouvement;
  const MissionIcon = tone.icon;
  const { container, booking, client, driver, vehicle } = mission;
  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      {/* Fil de la chronologie, jusqu'à la mission suivante. */}
      {!last && <span className="absolute left-[1.125rem] top-10 h-[calc(100%-2.5rem)] w-px bg-slate-200" aria-hidden="true" />}
      <span className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full ring-1 ring-inset ${tone.className}`} aria-hidden="true">
        <MissionIcon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <OriginLink
            to={`/containers/${container.id}`}
            className={`inline-flex min-h-11 items-center rounded font-mono text-sm font-semibold sm:min-h-6 ${
              cancelled ? 'text-slate-500 line-through decoration-slate-400' : 'text-slate-900'
            } hover:underline ${FOCUS_RING}`}
          >
            {container.container_number}
          </OriginLink>
          <ContainerTypeTag type={container.type} />
          {mission.tracked ? (
            <MissionStatusBadge status={mission.status} />
          ) : (
            cancelled && (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">Annulée</span>
            )
          )}
        </div>
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-slate-600">
          {mission.tracked ? (
            <>
              <When label={mission.ended_at && mission.ended_at === mission.started_at ? 'Le' : 'Début'} value={mission.started_at} />
              {mission.ended_at && mission.ended_at !== mission.started_at && <When label="Fin" value={mission.ended_at} />}
              {mission.status === 'en_cours' && <span className="font-medium text-blue-700">En route</span>}
            </>
          ) : (
            <time dateTime={mission.started_at} className="tabular-nums">
              {formatDateTime(mission.started_at)}
            </time>
          )}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
          {booking && (
            <span className="flex items-center gap-1.5">
              <DocumentIcon className="h-3.5 w-3.5 text-slate-500" />
              <span className="sr-only">Booking</span>
              <BookingRef id={booking.id} number={booking.booking_number} deleted={booking.is_deleted} className="min-h-11 text-xs sm:min-h-6" />
            </span>
          )}
          {client && (
            <OriginLink
              to={`/clients/${client.id}`}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded hover:text-slate-900 hover:underline sm:min-h-6 ${FOCUS_RING}`}
            >
              <UserIcon className="h-3.5 w-3.5 text-slate-500" />
              {client.name}
            </OriginLink>
          )}
          {perspective === 'vehicle' && driver && (
            <span className="flex items-center gap-1.5">
              <TruckIcon className="h-3.5 w-3.5 text-slate-500" />
              Chauffeur : {driver.full_name}
            </span>
          )}
          {perspective === 'driver' && vehicle && (
            <OriginLink
              to={`/vehicles/${vehicle.id}`}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded hover:text-slate-900 hover:underline sm:min-h-6 ${FOCUS_RING}`}
            >
              <TruckIcon className="h-3.5 w-3.5 text-slate-500" />
              <span className="sr-only">Véhicule</span>
              <span className="font-mono">{vehicle.plate_number}</span>
            </OriginLink>
          )}
          <span className="flex items-center gap-1.5">
            <UserIcon className="h-3.5 w-3.5 text-slate-500" />
            {mission.recorded_by ? `${mission.tracked ? 'Traité par' : 'par'} ${mission.recorded_by}` : 'Auteur non enregistré'}
          </span>
          {mission.ended_by && (
            <span className="flex items-center gap-1.5">
              <CheckIcon className="h-3.5 w-3.5 text-slate-500" />
              Terminée par {mission.ended_by}
            </span>
          )}
        </div>
        {cancelled && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-sm">
            <p className="text-amber-900">
              Annulée le <span className="tabular-nums">{formatDateTime(mission.cancelled_at)}</span>
            </p>
            {mission.cancel_reason && <p className="mt-1 break-words text-slate-700">« {mission.cancel_reason} »</p>}
          </div>
        )}
      </div>
    </li>
  );
}
