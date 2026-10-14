import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useDeleteVehicle, useVehicle, useVehicleMissions } from '../hooks/useVehicles';
import { useHereAsReturn } from '../hooks/useReturnTo';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import ConfirmDialog from '../components/ConfirmDialog';
import CopyButton from '../components/CopyButton';
import NotFound from '../components/NotFound';
import MissionHistory, { MISSIONS_PER_PAGE } from '../components/MissionHistory';
import AssignDriverDialog from '../components/AssignDriverDialog';
import { VehicleStatusBadge, VehicleTypeBadge } from '../components/VehicleBadges';
import {
  ArrowLeftIcon,
  CalendarIcon,
  GaugeIcon,
  LockIcon,
  PencilIcon,
  PhoneIcon,
  RouteIcon,
  ShieldIcon,
  TrashIcon,
  TruckIcon,
  UserIcon,
  UserPlusIcon,
} from '../components/icons';
import { VEHICLE_TYPE_LABELS, formatMileage, vehicleLabel } from '../utils/vehicleTypes';
import { canAssignDriver, canEditVehicle, deleteBlockedReason, driverChangeBlockedReason } from '../utils/vehicleAccess';
import { permitValidity } from '../utils/driverPermit';
import { formatDateTime } from '../utils/date';
import { formatPhone, phoneHref } from '../utils/phone';
import { initials } from '../utils/initials';
import { readId } from '../utils/listParams';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${FOCUS_RING}`;
const OUTLINE = `${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
const PRIMARY = `${BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:bg-slate-950`;

const longDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'Africa/Douala' });
const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;

/** Liste d'origine transmise par la liste (filtres compris) ; jamais une adresse externe. */
function listOrigin(from) {
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/vehicles';
}

/** Page de l'historique lue dans l'URL (?page=), nettoyée. */
function readPage(searchParams) {
  const page = Number(searchParams.get('page'));
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export default function VehicleDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const backTo = listOrigin(location.state?.from);
  const backState = location.state?.fromState ?? null;
  const validId = readId(id);
  // Formulaire ouvert d'ici (Modifier) : « Annuler » y ramène.
  const here = useHereAsReturn();

  const { can } = useAuth();
  const { showToast } = useToast();
  const { data: vehicle, isLoading, isError, error, refetch } = useVehicle(validId);
  const missionsPage = readPage(searchParams);
  const missions = useVehicleMissions(vehicle ? validId : null, { page: missionsPage, limit: MISSIONS_PER_PAGE });
  const deleteVehicle = useDeleteVehicle();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [assignOpen, setAssignOpen] = useState(false);

  const backLink = (
    <Link to={backTo} state={backState} className={`${OUTLINE} col-span-2`}>
      <ArrowLeftIcon className="h-4 w-4" />
      Retour à la liste
    </Link>
  );

  if (!validId || (isError && error?.status === 404)) {
    return <NotFound title="Véhicule introuvable" message="Ce véhicule n'existe pas ou a été supprimé." backLink={backLink} />;
  }

  if (isError) {
    return (
      <div className="mx-auto max-w-6xl">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="text-lg font-semibold text-red-800">Impossible de charger ce véhicule</h1>
          <p role="alert" className="mt-1 text-sm text-red-700">
            {error?.message || 'Impossible de charger ce véhicule.'}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => refetch()} className={`${BUTTON} border border-red-300 bg-white text-red-700 hover:bg-red-100`}>
              Réessayer
            </button>
            {backLink}
          </div>
        </div>
      </div>
    );
  }

  if (isLoading || !vehicle) return <DetailSkeleton />;

  const plate = vehicle.plate_number;
  const label = vehicleLabel(vehicle);
  const canEdit = canEditVehicle(can);
  const canAssign = canAssignDriver(can);
  const canDelete = can('vehicles:delete');
  // Le serveur refusera (409) : on le dit avant, bouton désactivé et raison écrite.
  const deleteReason = deleteBlockedReason(vehicle);

  function confirmDeletion() {
    setDeleteError(null);
    deleteVehicle.mutate(vehicle.id, {
      onSuccess: () => {
        showToast(`Véhicule « ${plate} » supprimé.`);
        // Retour à la liste d'origine (filtres compris) ; elle ne le montre plus.
        navigate(backTo, { replace: true, state: backState });
      },
      onError: (err) => setDeleteError(err.message || 'Suppression impossible.'),
    });
  }

  return (
    <div className="mx-auto max-w-6xl">
      <nav aria-label="Fil d'Ariane" className="text-sm">
        <Link to={backTo} state={backState} className={`inline-flex min-h-6 items-center rounded text-slate-500 hover:text-slate-900 hover:underline ${FOCUS_RING}`}>
          Véhicules
        </Link>
        <span className="mx-2 text-slate-400" aria-hidden="true">
          /
        </span>
        <span className="break-all font-mono text-slate-700" aria-current="page">
          {plate}
        </span>
      </nav>

      <header className="mt-3 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <span
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-800 to-slate-950 text-white shadow-sm"
            aria-hidden="true"
          >
            <TruckIcon className="h-7 w-7" />
          </span>
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1">
              <h1 className="break-all font-mono text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{plate}</h1>
              <CopyButton compact text={plate} label={`Copier l'immatriculation ${plate}`} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <VehicleTypeBadge type={vehicle.type} />
              <VehicleStatusBadge status={vehicle.status} />
              {label && <span className="text-sm text-slate-700">{label}</span>}
            </div>
            {vehicle.created_at && <p className="mt-2 text-xs text-slate-500">Enregistré le {longDate.format(new Date(vehicle.created_at))}</p>}
          </div>
        </div>

        <div className="flex flex-col gap-2 lg:items-end">
          {/* Mobile : « Retour » sur toute la largeur, les actions deux par deux. */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end [&>*:last-child:nth-child(even)]:col-span-2">
            {backLink}
            {canAssign && (
              <button type="button" onClick={() => setAssignOpen(true)} className={OUTLINE}>
                <UserPlusIcon className="h-4 w-4 text-emerald-600" />
                Chauffeur
              </button>
            )}
            {canEdit && (
              <Link to={`/vehicles/${vehicle.id}/edit`} state={{ from: location.state?.from, fromState: location.state?.fromState, returnTo: here }} className={PRIMARY}>
                <PencilIcon className="h-4 w-4" />
                Modifier
              </Link>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setConfirmDelete(true);
                }}
                disabled={Boolean(deleteReason)}
                aria-describedby={deleteReason ? 'delete-blocked' : undefined}
                className={`${BUTTON} border border-red-200 bg-white text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-500 disabled:hover:bg-white`}
              >
                <TrashIcon className="h-4 w-4" />
                Supprimer
              </button>
            )}
          </div>
          {canDelete && deleteReason && (
            <p id="delete-blocked" className="text-xs text-slate-600 lg:max-w-sm lg:text-right">
              <LockIcon className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle" />
              Suppression impossible. {deleteReason}
            </p>
          )}
        </div>
      </header>

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-3">
        <InfoCard vehicle={vehicle} />
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <DriverSection vehicle={vehicle} canAssign={canAssign} onAssign={() => setAssignOpen(true)} />
          <MissionHistory
            perspective="vehicle"
            query={missions}
            page={missionsPage}
            onPageChange={(page) => setSearchParams(page > 1 ? { page: String(page) } : {}, { state: location.state })}
          />
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Supprimer ce véhicule ?"
        message={`Le véhicule « ${plate} » (${VEHICLE_TYPE_LABELS[vehicle.type] ?? vehicle.type}) sera retiré de la flotte${
          vehicle.driver ? ` et ${vehicle.driver.full_name} sera libéré` : ''
        }. Sa plaque pourra être réutilisée.`}
        confirmLabel="Supprimer"
        loading={deleteVehicle.isPending}
        error={deleteError}
        onConfirm={confirmDeletion}
        onCancel={() => setConfirmDelete(false)}
      />

      <AssignDriverDialog open={assignOpen} vehicle={vehicle} onClose={() => setAssignOpen(false)} />
    </div>
  );
}

function InfoCard({ vehicle }) {
  const label = vehicleLabel(vehicle);
  const mileage = formatMileage(vehicle.mileage);
  return (
    <aside aria-labelledby="vehicle-info-title" className="rounded-xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-6">
      <h2 id="vehicle-info-title" className="border-b border-slate-100 px-5 py-4 text-base font-semibold text-slate-900">
        Informations
      </h2>
      <dl className="divide-y divide-slate-100">
        <InfoRow icon={<TruckIcon className="h-4 w-4" />} label="Marque et modèle">
          {label ? <span className="break-words font-medium text-slate-900">{label}</span> : <Missing>Non renseignés</Missing>}
          <span className="block text-slate-600">{VEHICLE_TYPE_LABELS[vehicle.type] ?? vehicle.type}</span>
        </InfoRow>
        <InfoRow icon={<CalendarIcon className="h-4 w-4" />} label="Mise en circulation">
          {vehicle.year ? <span className="font-medium tabular-nums text-slate-900">{vehicle.year}</span> : <Missing>Non renseignée</Missing>}
        </InfoRow>
        <InfoRow icon={<GaugeIcon className="h-4 w-4" />} label="Kilométrage">
          {mileage ? <span className="font-medium tabular-nums text-slate-900">{mileage}</span> : <Missing>Non renseigné</Missing>}
        </InfoRow>
        <InfoRow icon={<RouteIcon className="h-4 w-4" />} label="Missions">
          <span className="font-medium tabular-nums text-slate-900">{vehicle.missions_count ? plural(vehicle.missions_count, 'mission') : 'Aucune mission'}</span>
          {vehicle.last_mission_at && (
            <span className="block text-slate-600">
              Dernière le <time dateTime={vehicle.last_mission_at} className="tabular-nums">{formatDateTime(vehicle.last_mission_at)}</time>
            </span>
          )}
        </InfoRow>
      </dl>
    </aside>
  );
}

function InfoRow({ icon, label, children }) {
  return (
    <div className="flex gap-3 px-5 py-4">
      <span className="mt-0.5 text-slate-500" aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
        <dd className="mt-1 text-sm">{children}</dd>
      </div>
    </div>
  );
}

function Missing({ children }) {
  return <span className="text-slate-500">{children}</span>;
}

const PERMIT_TONES = {
  valid: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  soon: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  expired: 'bg-red-50 text-red-700 ring-red-600/20',
};

function DriverSection({ vehicle, canAssign, onAssign }) {
  const driver = vehicle.driver;
  const blocked = driverChangeBlockedReason(vehicle);
  const validity = permitValidity(driver?.permit_expiry ?? null);
  return (
    <section aria-labelledby="driver-title" className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
        <h2 id="driver-title" className="text-base font-semibold text-slate-900">
          Chauffeur
        </h2>
        {canAssign && driver && (
          <button
            type="button"
            onClick={onAssign}
            className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-100 sm:min-h-9 ${FOCUS_RING}`}
          >
            <UserPlusIcon className="h-4 w-4 text-emerald-600" />
            {blocked ? 'Voir' : 'Changer'}
          </button>
        )}
      </div>
      {driver ? (
        <div className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-start">
          <span
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-slate-900 text-base font-semibold text-white"
            aria-hidden="true"
          >
            {initials(driver.full_name)}
          </span>
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <p className="break-words text-base font-semibold text-slate-900">{driver.full_name}</p>
              {driver.phone ? (
                <a
                  href={phoneHref(driver.phone)}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded text-sm tabular-nums text-slate-700 hover:text-slate-900 hover:underline sm:min-h-6 ${FOCUS_RING}`}
                >
                  <PhoneIcon className="h-4 w-4 text-slate-500" />
                  {formatPhone(driver.phone)}
                </a>
              ) : (
                <p className="text-sm text-slate-500">Téléphone non renseigné</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="flex items-center gap-1.5 text-slate-700">
                <ShieldIcon className="h-4 w-4 text-slate-500" />
                {driver.permit_number ? (
                  <>
                    Permis <span className="font-mono">{driver.permit_number}</span>
                    {driver.permit_category && <span className="text-slate-500">· catégorie {driver.permit_category}</span>}
                  </>
                ) : (
                  <span className="text-slate-500">Permis non renseigné</span>
                )}
              </span>
              {validity && (
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${PERMIT_TONES[validity.state]}`}>{validity.label}</span>
              )}
            </div>
            {blocked && (
              <p className="flex items-start gap-1.5 text-xs text-slate-600">
                <LockIcon className="mt-px h-3.5 w-3.5" />
                {blocked}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center px-6 py-8 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
            <UserIcon className="h-5 w-5" />
          </span>
          <p className="mt-3 text-sm font-medium text-slate-700">Aucun chauffeur affecté</p>
          {canAssign ? (
            <button type="button" onClick={onAssign} className={`${PRIMARY} mt-4`}>
              <UserPlusIcon className="h-4 w-4" />
              Affecter un chauffeur
            </button>
          ) : (
            <p className="mt-1 text-sm text-slate-500">Un administrateur ou un superviseur peut en affecter un.</p>
          )}
        </div>
      )}
    </section>
  );
}

// Squelette à la forme de la page : rien ne saute à l'arrivée des données.
function DetailSkeleton() {
  const bar = 'rounded bg-slate-200 motion-safe:animate-pulse';
  return (
    <div role="status" aria-busy="true" aria-label="Chargement du véhicule" className="mx-auto max-w-6xl">
      <span className="sr-only">Chargement du véhicule…</span>
      <div aria-hidden="true">
        <div className={`h-4 w-40 ${bar}`} />
        <div className="mt-4 flex items-center gap-4">
          <div className="h-14 w-14 rounded-2xl bg-slate-200 motion-safe:animate-pulse" />
          <div className="space-y-2">
            <div className={`h-7 w-56 ${bar}`} />
            <div className={`h-5 w-72 max-w-full ${bar}`} />
          </div>
        </div>
        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          <div className="h-80 rounded-xl border border-slate-200 bg-white" />
          <div className="space-y-6 lg:col-span-2">
            <div className="h-36 rounded-xl border border-slate-200 bg-white" />
            <div className="h-64 rounded-xl border border-slate-200 bg-white" />
          </div>
        </div>
      </div>
    </div>
  );
}
