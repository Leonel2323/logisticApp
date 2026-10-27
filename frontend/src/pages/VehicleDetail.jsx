import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  useDeleteVehicle,
  useEndMaintenance,
  useEndMission,
  useStartMaintenance,
  useVehicle,
  useVehicleMissions,
} from '../hooks/useVehicles';
import { useHereAsReturn, useOrigin } from '../hooks/useReturnTo';
import OriginLink from '../components/OriginLink';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import ConfirmDialog from '../components/ConfirmDialog';
import CopyButton from '../components/CopyButton';
import NotFound from '../components/NotFound';
import MissionHistory, { MISSIONS_PER_PAGE } from '../components/MissionHistory';
import AssignDriverDialog from '../components/AssignDriverDialog';
import { AttachTrailerDialog, VehicleActionDialog } from '../components/VehicleStateDialogs';
import { VehicleStatusBadge, VehicleTypeBadge } from '../components/VehicleBadges';
import {
  AlertIcon,
  ArrowLeftIcon,
  CalendarIcon,
  CheckCircleIcon,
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
  WrenchIcon,
} from '../components/icons';
import Breadcrumbs from '../components/Breadcrumbs';
import { LEGACY_TRAILER_TYPE, TRACTOR_SEMI_TYPE, VEHICLE_TYPE_LABELS, formatMileage, vehicleLabel, vehicleTypeText } from '../utils/vehicleTypes';
import {
  canAssignDriver,
  canEditVehicle,
  canEndMission,
  canManageMaintenance,
  deleteBlockedReason,
  driverChangeBlockedReason,
  maintenanceBlockedReason,
} from '../utils/vehicleAccess';
import { permitMismatch, permitValidity } from '../utils/driverPermit';
import { AUTO_STATUS_REASON, statusReasonLabel } from '../utils/driverTypes';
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

/** Page de l'historique lue dans l'URL (?page=), nettoyée. */
function readPage(searchParams) {
  const page = Number(searchParams.get('page'));
  return Number.isInteger(page) && page > 0 ? page : 1;
}

/** Ordre de l'historique lu dans l'URL (?order=asc : chronologique), sinon les plus récentes d'abord. */
function readOrder(searchParams) {
  return searchParams.get('order') === 'asc' ? 'asc' : 'desc';
}

/** Mission en cours du véhicule, parmi ses dernières missions (null si aucune ou hors de la fiche). */
function openMission(vehicle) {
  const missions = vehicle.recent_missions ?? [];
  return missions.find((mission) => mission.id === vehicle.open_mission_id) ?? missions.find((mission) => mission.status === 'en_cours') ?? null;
}

// Changements d'état confirmés depuis la fiche : texte de la fenêtre et message de réussite.
const STATE_ACTIONS = {
  'end-mission': {
    title: 'Terminer la mission ?',
    confirmLabel: 'Terminer la mission',
    pendingLabel: 'Enregistrement…',
    notePlaceholder: 'Ex. conteneur livré, retour au parc…',
    description: (plate) => `La mission se termine maintenant. Le véhicule ${plate} redevient disponible pour une autre mission.`,
    success: (plate) => `Mission terminée : ${plate} est de nouveau disponible.`,
  },
  maintenance: {
    title: 'Mettre en maintenance ?',
    confirmLabel: 'Mettre en maintenance',
    pendingLabel: 'Enregistrement…',
    notePlaceholder: 'Ex. vidange, pneus, freins…',
    description: (plate) => `Le véhicule ${plate} ne pourra plus partir en mission jusqu’à la fin de la maintenance.`,
    success: (plate) => `${plate} est en maintenance.`,
  },
  'end-maintenance': {
    title: 'Terminer la maintenance ?',
    confirmLabel: 'Terminer la maintenance',
    pendingLabel: 'Enregistrement…',
    notePlaceholder: 'Ex. réparation terminée, contrôle effectué…',
    description: (plate) => `Confirmez que la maintenance est terminée : le véhicule ${plate} redevient disponible pour une mission.`,
    success: (plate) => `Maintenance terminée : ${plate} est de nouveau disponible.`,
  },
};

export default function VehicleDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  // Retour à la page d'origine (liste filtrée, autre fiche, notifications…), sinon à la liste.
  const origin = useOrigin('/vehicles');
  const validId = readId(id);
  // Formulaire ouvert d'ici (Modifier) : « Annuler » y ramène.
  const here = useHereAsReturn();

  const { can } = useAuth();
  const { showToast } = useToast();
  const { data: vehicle, isLoading, isError, error, refetch } = useVehicle(validId);
  const missionsPage = readPage(searchParams);
  const missionsOrder = readOrder(searchParams);
  const missions = useVehicleMissions(vehicle ? validId : null, {
    page: missionsPage,
    limit: MISSIONS_PER_PAGE,
    ...(missionsOrder === 'asc' && { order: 'asc' }),
  });
  const deleteVehicle = useDeleteVehicle();
  const endMission = useEndMission();
  const startMaintenance = useStartMaintenance();
  const endMaintenance = useEndMaintenance();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [assignOpen, setAssignOpen] = useState(false);
  // Fenêtre de changement d'état ouverte : 'end-mission', 'maintenance', 'end-maintenance' ou 'attach'.
  const [stateDialog, setStateDialog] = useState(null);
  const [stateError, setStateError] = useState(null);

  const backLink = (
    <Link to={origin.to} state={origin.state} className={`${OUTLINE} col-span-2`}>
      <ArrowLeftIcon className="h-4 w-4" />
      {origin.label}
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
  // Une remorque seule (ancien type) ne reçoit pas de chauffeur : le serveur la refuse (409).
  const canAssign = canAssignDriver(can) && vehicle.type !== LEGACY_TRAILER_TYPE;
  const canDelete = can('vehicles:delete');
  // Le serveur refusera (409) : on le dit avant, bouton désactivé et raison écrite.
  const deleteReason = deleteBlockedReason(vehicle);
  const current = openMission(vehicle);
  const tractor = vehicle.type === TRACTOR_SEMI_TYPE;
  const legacyTrailer = vehicle.type === LEGACY_TRAILER_TYPE;
  const stateMutations = { 'end-mission': endMission, maintenance: startMaintenance, 'end-maintenance': endMaintenance };
  const stateAction = STATE_ACTIONS[stateDialog] ?? null;

  function openState(action) {
    setStateError(null);
    setStateDialog(action);
  }

  function confirmState(note) {
    const action = stateDialog;
    setStateError(null);
    const variables = { id: vehicle.id, reason: note, ...(action === 'end-mission' && current && { missionId: current.id }) };
    stateMutations[action].mutate(variables, {
      onSuccess: () => {
        showToast(STATE_ACTIONS[action].success(plate));
        setStateDialog(null);
      },
      onError: (err) => setStateError(err?.message || 'Opération impossible. Réessayez.'),
    });
  }

  function historyParams({ page = 1, order = missionsOrder }) {
    return { ...(page > 1 && { page: String(page) }), ...(order === 'asc' && { order: 'asc' }) };
  }

  function confirmDeletion() {
    setDeleteError(null);
    deleteVehicle.mutate(vehicle.id, {
      onSuccess: () => {
        showToast(`Véhicule « ${plate} » supprimé.`);
        // Retour à la page d'origine (filtres compris) ; elle ne le montre plus.
        navigate(origin.to, { replace: true, state: origin.state });
      },
      onError: (err) => setDeleteError(err.message || 'Suppression impossible.'),
    });
  }

  return (
    <div className="mx-auto max-w-6xl">
      <Breadcrumbs items={[{ label: 'Véhicules', to: origin.listHref }, { label: plate, className: 'break-all font-mono' }]} />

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
            {tractor && (
              <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm text-slate-600">
                Semi-remorque
                {vehicle.trailer_plate_number ? (
                  <span className="break-all font-mono font-medium text-slate-900">{vehicle.trailer_plate_number}</span>
                ) : (
                  <span className="font-medium text-amber-800">non renseignée</span>
                )}
              </p>
            )}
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
          {legacyTrailer ? (
            <LegacyTrailerPanel vehicle={vehicle} canAttach={canManageMaintenance(can)} onAttach={() => openState('attach')} />
          ) : (
            <StatePanel
              vehicle={vehicle}
              mission={current}
              canEnd={canEndMission(can)}
              canMaintain={canManageMaintenance(can)}
              onAction={openState}
            />
          )}
          <DriverSection vehicle={vehicle} canAssign={canAssign} legacy={legacyTrailer} onAssign={() => setAssignOpen(true)} />
          <MissionHistory
            perspective="vehicle"
            query={missions}
            page={missionsPage}
            order={missionsOrder}
            onOrderChange={(order) => setSearchParams(historyParams({ order }), { state: location.state })}
            onPageChange={(page) => setSearchParams(historyParams({ page }), { state: location.state })}
          />
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Supprimer ce véhicule ?"
        message={`Le véhicule « ${plate} » (${vehicleTypeText(vehicle.type)}) sera retiré de la flotte${
          vehicle.driver ? ` et ${vehicle.driver.full_name} sera libéré` : ''
        }. Sa plaque pourra être réutilisée.`}
        confirmLabel="Supprimer"
        loading={deleteVehicle.isPending}
        error={deleteError}
        onConfirm={confirmDeletion}
        onCancel={() => setConfirmDelete(false)}
      />

      <AssignDriverDialog open={assignOpen} vehicle={vehicle} onClose={() => setAssignOpen(false)} />

      <VehicleActionDialog
        open={Boolean(stateAction)}
        title={stateAction?.title ?? ''}
        description={stateAction?.description(plate)}
        confirmLabel={stateAction?.confirmLabel ?? ''}
        pendingLabel={stateAction?.pendingLabel ?? ''}
        notePlaceholder={stateAction?.notePlaceholder}
        pending={Boolean(stateAction) && stateMutations[stateDialog].isPending}
        error={stateError}
        onConfirm={confirmState}
        onClose={() => setStateDialog(null)}
      >
        {stateDialog === 'end-mission' && current && <MissionSummary mission={current} />}
      </VehicleActionDialog>

      {legacyTrailer && (
        <AttachTrailerDialog
          open={stateDialog === 'attach'}
          trailer={vehicle}
          onClose={() => setStateDialog(null)}
          onAttached={({ tractor: target }) => {
            showToast(`Remorque ${plate} rattachée au tracteur ${target.plate_number}.`);
            // La remorque est archivée : sa fiche n'existe plus, celle du tracteur la montre.
            navigate(`/vehicles/${target.id}`, { replace: true, state: { from: origin.to, fromState: origin.state } });
          }}
        />
      )}
    </div>
  );
}

const PANEL_TONES = {
  disponible: { icon: CheckCircleIcon, className: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  en_mission: { icon: TruckIcon, className: 'bg-blue-50 text-blue-700 ring-blue-200' },
  maintenance: { icon: WrenchIcon, className: 'bg-amber-50 text-amber-800 ring-amber-200' },
};

/** Conteneur, booking et chauffeur d'une mission, en une ligne (fenêtre de fin de mission, état). */
function MissionSummary({ mission }) {
  return (
    <dl className="grid gap-x-4 gap-y-1 rounded-lg bg-slate-50 px-3 py-2.5 text-sm ring-1 ring-inset ring-slate-200 sm:grid-cols-[auto_1fr]">
      <dt className="text-slate-500">Conteneur</dt>
      <dd className="font-mono font-medium text-slate-900">
        {mission.container?.container_number}
        {mission.container?.type && <span className="ml-2 font-sans text-xs font-normal text-slate-600">{mission.container.type}</span>}
      </dd>
      {mission.booking && (
        <>
          <dt className="text-slate-500">Booking</dt>
          <dd className="font-mono text-slate-900">{mission.booking.booking_number}</dd>
        </>
      )}
      <dt className="text-slate-500">Début</dt>
      <dd className="tabular-nums text-slate-900">
        <time dateTime={mission.started_at}>{formatDateTime(mission.started_at)}</time>
      </dd>
      {mission.driver && (
        <>
          <dt className="text-slate-500">Chauffeur</dt>
          <dd className="text-slate-900">{mission.driver.full_name}</dd>
        </>
      )}
    </dl>
  );
}

/**
 * État du véhicule et l'action qui le fait avancer : terminer la mission en cours, mettre en
 * maintenance, ou terminer la maintenance. Le statut ne se saisit jamais à la main.
 */
function StatePanel({ vehicle, mission, canEnd, canMaintain, onAction }) {
  const tone = PANEL_TONES[vehicle.status] ?? PANEL_TONES.disponible;
  const Icon = tone.icon;
  const maintenanceBlocked = maintenanceBlockedReason(vehicle);
  let text;
  let action = null;
  let restricted = null;
  if (vehicle.status === 'en_mission') {
    text = mission ? (
      <>
        En mission depuis le <time dateTime={mission.started_at} className="tabular-nums">{formatDateTime(mission.started_at)}</time>, avec le conteneur{' '}
        <OriginLink to={`/containers/${mission.container.id}`} className={`rounded font-mono font-medium text-slate-900 hover:underline ${FOCUS_RING}`}>
          {mission.container.container_number}
        </OriginLink>
        .
      </>
    ) : (
      'En mission. Terminez-la au retour du véhicule.'
    );
    if (canEnd) {
      action = (
        <button type="button" onClick={() => onAction('end-mission')} className={PRIMARY}>
          <CheckCircleIcon className="h-4 w-4" />
          Terminer la mission
        </button>
      );
    } else restricted = 'Un opérateur, un superviseur ou un administrateur termine la mission.';
  } else if (vehicle.status === 'maintenance') {
    text = 'En maintenance : il ne part pas en mission tant que la maintenance n’est pas terminée.';
    if (canMaintain) {
      action = (
        <button type="button" onClick={() => onAction('end-maintenance')} className={PRIMARY}>
          <CheckCircleIcon className="h-4 w-4" />
          Terminer la maintenance
        </button>
      );
    } else restricted = 'Un superviseur ou un administrateur termine la maintenance.';
  } else {
    text = 'Disponible : il peut partir en mission au traitement d’un conteneur.';
    if (canMaintain && !maintenanceBlocked) {
      action = (
        <button type="button" onClick={() => onAction('maintenance')} className={OUTLINE}>
          <WrenchIcon className="h-4 w-4 text-amber-700" />
          Mettre en maintenance
        </button>
      );
    }
  }
  return (
    <section aria-labelledby="state-title" className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
        <h2 id="state-title" className="text-base font-semibold text-slate-900">
          État du véhicule
        </h2>
        <VehicleStatusBadge status={vehicle.status} />
      </div>
      <div className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ring-1 ring-inset ${tone.className}`} aria-hidden="true">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 text-sm text-slate-700">
          <p>{text}</p>
          {mission?.driver && vehicle.status === 'en_mission' && <p className="mt-0.5 text-slate-600">Chauffeur : {mission.driver.full_name}</p>}
          {restricted && <p className="mt-1 text-xs text-slate-500">{restricted}</p>}
        </div>
        {action && <div className="grid sm:shrink-0">{action}</div>}
      </div>
    </section>
  );
}

/** Ancienne remorque seule : elle se rattache au tracteur qui la tire, puis est archivée. */
function LegacyTrailerPanel({ vehicle, canAttach, onAttach }) {
  return (
    <section aria-labelledby="legacy-title" className="rounded-xl border border-amber-200 bg-amber-50/70 shadow-sm">
      <div className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-amber-700 ring-1 ring-inset ring-amber-200" aria-hidden="true">
          <AlertIcon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <h2 id="legacy-title" className="font-semibold text-amber-950">
            Remorque seule (ancien type)
          </h2>
          <p className="mt-0.5 text-amber-900">
            Une remorque s’enregistre désormais avec son tracteur (« Tracteur + semi-remorque »). Rattachez{' '}
            <span className="font-mono font-medium">{vehicle.plate_number}</span> au tracteur qui la tire : elle ne peut pas partir seule en mission.
          </p>
          {!canAttach && <p className="mt-1 text-xs text-amber-900">Un superviseur ou un administrateur peut la rattacher.</p>}
        </div>
        {canAttach && (
          <div className="grid sm:shrink-0">
            <button type="button" onClick={onAttach} className={PRIMARY}>
              <TruckIcon className="h-4 w-4" />
              Rattacher à un tracteur
            </button>
          </div>
        )}
      </div>
    </section>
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
        <InfoRow icon={<TruckIcon className="h-4 w-4" />} label={vehicle.type === TRACTOR_SEMI_TYPE ? 'Immatriculations' : 'Immatriculation'}>
          {vehicle.type === TRACTOR_SEMI_TYPE ? (
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 lg:grid-cols-1 xl:grid-cols-[auto_minmax(0,1fr)]">
              <dt className="text-slate-600">Tracteur</dt>
              <dd className="break-all font-mono font-medium text-slate-900">{vehicle.plate_number}</dd>
              <dt className="text-slate-600">Semi-remorque</dt>
              <dd className="min-w-0">
                {vehicle.trailer_plate_number ? (
                  <span className="break-all font-mono font-medium text-slate-900">{vehicle.trailer_plate_number}</span>
                ) : (
                  <span className="text-amber-800">Non renseignée — à compléter</span>
                )}
              </dd>
            </dl>
          ) : (
            <span className="break-all font-mono font-medium text-slate-900">{vehicle.plate_number}</span>
          )}
        </InfoRow>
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

/**
 * Pourquoi le chauffeur de ce véhicule ne peut pas conduire (le serveur refusera la sortie de
 * conteneur) : hors service (motif ou permis expiré), ou permis qui ne permet pas ce type.
 */
function driverWarning(driver, vehicleType) {
  if (!driver) return null;
  if (driver.status === 'inactif') {
    return driver.status_reason === AUTO_STATUS_REASON
      ? {
          title: 'Hors service',
          text: "permis expiré : aucune sortie de conteneur n'est possible avec ce chauffeur jusqu'au renouvellement de son permis.",
        }
      : {
          title: 'Hors service',
          text: `${statusReasonLabel(driver) ?? 'motif non précisé'} : aucune sortie de conteneur n'est possible avec ce chauffeur. Remettez-le en service ou retirez-le du véhicule.`,
        };
  }
  const mismatch = permitMismatch(driver, vehicleType);
  if (!mismatch) return null;
  return {
    title: 'Permis non conforme',
    text: `${mismatch.charAt(0).toLowerCase()}${mismatch.slice(1)} Les sorties de conteneur avec ce chauffeur seront refusées.`,
  };
}

function DriverSection({ vehicle, canAssign, legacy, onAssign }) {
  const driver = vehicle.driver;
  const blocked = driverChangeBlockedReason(vehicle);
  const validity = permitValidity(driver?.permit_expiry ?? null);
  const warning = driverWarning(driver, vehicle.type);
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
            {warning && (
              <p role="note" className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800 ring-1 ring-inset ring-red-200">
                <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>
                  <span className="font-semibold">{warning.title}</span> — {warning.text}
                </span>
              </p>
            )}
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
            <p className="mt-1 text-sm text-slate-500">
              {legacy ? 'Une remorque seule ne reçoit pas de chauffeur : rattachez-la au tracteur qui la tire.' : 'Un administrateur ou un superviseur peut en affecter un.'}
            </p>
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
