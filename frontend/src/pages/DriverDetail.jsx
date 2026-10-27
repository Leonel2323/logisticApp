import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useDeleteDriver, useDriver, useDriverMissions } from '../hooks/useDrivers';
import { useHereAsReturn, useOrigin } from '../hooks/useReturnTo';
import OriginLink from '../components/OriginLink';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import ConfirmDialog from '../components/ConfirmDialog';
import CopyButton from '../components/CopyButton';
import NotFound from '../components/NotFound';
import AssignVehicleDialog from '../components/AssignVehicleDialog';
import DriverStatusDialog from '../components/DriverStatusDialog';
import MissionHistory, { MISSIONS_PER_PAGE } from '../components/MissionHistory';
import { CategoryTag, DriverAvatar, DriverReasonTag, DriverStatusBadge, PermitBadge } from '../components/DriverBadges';
import { VehicleStatusBadge, VehicleTypeBadge } from '../components/VehicleBadges';
import {
  AlertIcon,
  ArrowLeftIcon,
  CalendarIcon,
  ClockIcon,
  LockIcon,
  MailIcon,
  PencilIcon,
  PhoneIcon,
  RouteIcon,
  ShieldIcon,
  TrashIcon,
  TruckIcon,
  UndoIcon,
  UserCheckIcon,
  UserPlusIcon,
  UserXIcon,
} from '../components/icons';
import Breadcrumbs from '../components/Breadcrumbs';
import {
  assignBlockedReason,
  canAssignVehicle,
  canChangeDriverStatus,
  canEditDriver,
  deleteBlockedReason,
  unassignBlockedReason,
} from '../utils/driverAccess';
import { AUTO_STATUS_REASON, driverFullName, statusReasonLabel } from '../utils/driverTypes';
import { permitMismatch, permitValidity } from '../utils/driverPermit';
import { formatDate, formatDateTime, todayInDouala } from '../utils/date';
import { formatPhone, phoneHref } from '../utils/phone';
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

export default function DriverDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  // Retour à la page d'origine (liste filtrée, autre fiche, notifications…), sinon à la liste.
  const origin = useOrigin('/drivers');
  const validId = readId(id);
  // Formulaire ouvert d'ici (Modifier) : « Annuler » y ramène.
  const here = useHereAsReturn();

  const { can } = useAuth();
  const { showToast } = useToast();
  const { data: driver, isLoading, isError, error, refetch } = useDriver(validId);
  const missionsPage = readPage(searchParams);
  const missions = useDriverMissions(driver ? validId : null, { page: missionsPage, limit: MISSIONS_PER_PAGE });
  const deleteDriver = useDeleteDriver();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [assignOpen, setAssignOpen] = useState(false);
  // Fenêtre du statut : « deactivate » (mettre hors service, ou modifier l'arrêt) ou « reactivate ».
  const [statusDialog, setStatusDialog] = useState(null);

  const backLink = (
    <Link to={origin.to} state={origin.state} className={`${OUTLINE} col-span-2`}>
      <ArrowLeftIcon className="h-4 w-4" />
      {origin.label}
    </Link>
  );

  if (!validId || (isError && error?.status === 404)) {
    return <NotFound title="Chauffeur introuvable" message="Ce chauffeur n'existe pas ou a été supprimé." backLink={backLink} />;
  }

  if (isError) {
    return (
      <div className="mx-auto max-w-6xl">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="text-lg font-semibold text-red-800">Impossible de charger ce chauffeur</h1>
          <p role="alert" className="mt-1 text-sm text-red-700">
            {error?.message || 'Impossible de charger ce chauffeur.'}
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

  if (isLoading || !driver) return <DetailSkeleton />;

  const name = driverFullName(driver);
  const canEdit = canEditDriver(can);
  const canAssign = canAssignVehicle(can);
  const canDelete = can('drivers:delete');
  const canChangeStatus = canChangeDriverStatus(can);
  // Le serveur refusera (409) : on le dit avant, bouton désactivé et raison écrite.
  const deleteReason = deleteBlockedReason(driver);
  const validity = permitValidity(driver.permit_expiry ?? null);
  // Arrêt constaté seul (permis échu) : il se lève au renouvellement, pas par un bouton.
  const autoStop = driver.status === 'inactif' && driver.status_reason === AUTO_STATUS_REASON;
  const manualStop = driver.status === 'inactif' && !autoStop;
  const editState = { from: location.state?.from, fromState: location.state?.fromState, returnTo: here };

  function confirmDeletion() {
    setDeleteError(null);
    deleteDriver.mutate(driver.id, {
      onSuccess: () => {
        showToast(`Chauffeur « ${name} » supprimé.`);
        // Retour à la page d'origine (filtres compris) ; elle ne le montre plus.
        navigate(origin.to, { replace: true, state: origin.state });
      },
      onError: (err) => setDeleteError(err.message || 'Suppression impossible.'),
    });
  }

  return (
    <div className="mx-auto max-w-6xl">
      <Breadcrumbs items={[{ label: 'Chauffeurs', to: origin.listHref }, { label: name }]} />

      <header className="mt-3 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <DriverAvatar driver={driver} size="lg" />
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <DriverStatusBadge status={driver.status} />
              <DriverReasonTag driver={driver} />
              {driver.permit_category && <CategoryTag category={driver.permit_category} />}
              <PermitBadge expiry={driver.permit_expiry} />
            </div>
            {driver.created_at && <p className="mt-2 text-xs text-slate-500">Enregistré le {longDate.format(new Date(driver.created_at))}</p>}
          </div>
        </div>

        <div className="flex flex-col gap-2 lg:items-end">
          {/* Mobile : « Retour » sur toute la largeur, les actions deux par deux. */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end [&>*:last-child:nth-child(even)]:col-span-2">
            {backLink}
            {canAssign && (
              <button type="button" onClick={() => setAssignOpen(true)} className={OUTLINE}>
                <TruckIcon className="h-4 w-4 text-emerald-600" />
                Véhicule
              </button>
            )}
            {canEdit && (
              <Link to={`/drivers/${driver.id}/edit`} state={editState} className={PRIMARY}>
                <PencilIcon className="h-4 w-4" />
                Modifier
              </Link>
            )}
            {canChangeStatus && driver.status === 'actif' && (
              <button type="button" onClick={() => setStatusDialog('deactivate')} className={OUTLINE}>
                <UserXIcon className="h-4 w-4 text-amber-600" />
                Hors service
              </button>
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

      {autoStop && validity && <ExpiredStop validity={validity} editLink={canEdit ? { to: `/drivers/${driver.id}/edit`, state: editState } : null} />}
      {manualStop && (
        <StopPanel
          driver={driver}
          canChange={canChangeStatus}
          onReactivate={() => setStatusDialog('reactivate')}
          onEdit={() => setStatusDialog('deactivate')}
        />
      )}
      {!autoStop && validity && validity.state !== 'valid' && <PermitAlert validity={validity} stopped={manualStop} />}

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-3">
        <InfoCard driver={driver} validity={validity} />
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <VehicleSection driver={driver} canAssign={canAssign} onAssign={() => setAssignOpen(true)} />
          <MissionHistory
            perspective="driver"
            query={missions}
            page={missionsPage}
            onPageChange={(page) => setSearchParams(page > 1 ? { page: String(page) } : {}, { state: location.state })}
          />
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Supprimer ce chauffeur ?"
        message={`Le chauffeur « ${name} » sera retiré de la liste.${
          driver.permit_number ? ` Son numéro de permis ${driver.permit_number} pourra être réutilisé.` : ''
        }`}
        confirmLabel="Supprimer"
        loading={deleteDriver.isPending}
        error={deleteError}
        onConfirm={confirmDeletion}
        onCancel={() => setConfirmDelete(false)}
      />

      <AssignVehicleDialog open={assignOpen} driver={driver} onClose={() => setAssignOpen(false)} />
      <DriverStatusDialog
        open={statusDialog !== null}
        mode={statusDialog ?? 'deactivate'}
        driver={driver}
        onClose={() => setStatusDialog(null)}
        onRenewPermit={canEdit ? () => navigate(`/drivers/${driver.id}/edit`, { state: editState }) : undefined}
      />
    </div>
  );
}

/** Bandeau sous l'en-tête : permis proche de l'échéance (orange), ou échu chez un chauffeur arrêté pour un autre motif (rouge). */
function PermitAlert({ validity, stopped }) {
  const expired = validity.state === 'expired';
  const tone = expired ? 'border-red-200 bg-red-50 text-red-900' : 'border-amber-200 bg-amber-50 text-amber-900';
  const chip = expired ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800';
  return (
    <div role="alert" className={`mt-6 flex items-start gap-3 rounded-xl border p-4 text-sm ${tone}`}>
      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${chip}`} aria-hidden="true">
        {expired ? <AlertIcon className="h-4 w-4" /> : <ClockIcon className="h-4 w-4" />}
      </span>
      <p>
        <span className="font-semibold">{validity.label}.</span>{' '}
        {expired
          ? stopped
            ? 'Le permis devra être renouvelé avant sa reprise.'
            : 'Faites renouveler ce permis.'
          : 'Pensez à faire renouveler ce permis avant son échéance : à la date d’expiration, le chauffeur sera mis hors service automatiquement.'}
      </p>
    </div>
  );
}

/** Arrêt automatique : permis échu. Il se lève dès que le permis renouvelé est enregistré. */
function ExpiredStop({ validity, editLink }) {
  return (
    <div role="alert" className="mt-6 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700" aria-hidden="true">
          <AlertIcon className="h-4 w-4" />
        </span>
        <p>
          <span className="block font-semibold">Hors service : permis expiré</span>
          {validity.label}. Ce chauffeur n’est plus proposé pour une affectation ni pour une sortie. Il sera remis en service dès que le
          permis renouvelé sera enregistré.
        </p>
      </div>
      {editLink && (
        <Link
          to={editLink.to}
          state={editLink.state}
          className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-800 transition hover:bg-red-100 ${FOCUS_RING}`}
        >
          <PencilIcon className="h-4 w-4" />
          Renouveler le permis
        </Link>
      )}
    </div>
  );
}

/** Arrêt posé par un responsable : motif, précision, depuis quand et par qui, retour prévu ; actions selon le rôle. */
function StopPanel({ driver, canChange, onReactivate, onEdit }) {
  const reason = statusReasonLabel(driver);
  const overdue = driver.status_until && driver.status_until < todayInDouala();
  return (
    <section aria-label={`Hors service : ${reason}`} className="mt-6 rounded-xl border border-slate-300 bg-slate-50 p-4 text-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-700" aria-hidden="true">
            <UserXIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0 space-y-1">
            <p className="font-semibold text-slate-900">Hors service · {reason}</p>
            {driver.status_note && <p className="break-words text-slate-700">{driver.status_note}</p>}
            <p className="text-slate-600">
              {driver.status_changed_at && (
                <>
                  Depuis le <span className="tabular-nums">{formatDateTime(driver.status_changed_at)}</span>
                  {driver.status_changed_by_name ? ` par ${driver.status_changed_by_name}` : ''}
                  {driver.status_until ? ' · ' : ''}
                </>
              )}
              {driver.status_until && (
                <span className={overdue ? 'font-medium text-amber-800' : undefined}>
                  Retour prévu le <span className="tabular-nums">{formatDate(driver.status_until)}</span>
                  {overdue ? ' (dépassé)' : ''}
                </span>
              )}
            </p>
            <p className="text-slate-600">Il n’est proposé ni pour une affectation ni pour une sortie ; son historique reste consultable.</p>
          </div>
        </div>
        {canChange && (
          <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex">
            <button type="button" onClick={onEdit} className={OUTLINE}>
              <PencilIcon className="h-4 w-4" />
              Modifier l&apos;arrêt
            </button>
            <button type="button" onClick={onReactivate} className={PRIMARY}>
              <UserCheckIcon className="h-4 w-4" />
              Remettre en service
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function InfoCard({ driver, validity }) {
  return (
    <aside aria-labelledby="driver-info-title" className="rounded-xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-6">
      <h2 id="driver-info-title" className="border-b border-slate-100 px-5 py-4 text-base font-semibold text-slate-900">
        Informations
      </h2>
      <dl className="divide-y divide-slate-100">
        <InfoRow icon={<PhoneIcon className="h-4 w-4" />} label="Téléphone">
          {driver.phone ? (
            <a
              href={phoneHref(driver.phone)}
              className={`inline-flex min-h-11 items-center rounded font-medium tabular-nums text-slate-900 hover:underline sm:min-h-6 ${FOCUS_RING}`}
            >
              {formatPhone(driver.phone)}
            </a>
          ) : (
            <Missing>Non renseigné</Missing>
          )}
        </InfoRow>
        <InfoRow icon={<MailIcon className="h-4 w-4" />} label="E-mail">
          {driver.email ? (
            <a
              href={`mailto:${driver.email}`}
              className={`inline-flex min-h-11 items-center break-all rounded font-medium text-slate-900 hover:underline sm:min-h-6 ${FOCUS_RING}`}
            >
              {driver.email}
            </a>
          ) : (
            <Missing>Non renseigné</Missing>
          )}
        </InfoRow>
        <InfoRow icon={<ShieldIcon className="h-4 w-4" />} label="Permis de conduire">
          {driver.permit_number ? (
            <span className="flex items-center gap-1">
              <span className="break-all font-mono font-medium text-slate-900">{driver.permit_number}</span>
              <CopyButton compact text={driver.permit_number} label={`Copier le numéro de permis ${driver.permit_number}`} />
            </span>
          ) : (
            <Missing>Non renseigné</Missing>
          )}
          {driver.permit_category && <span className="block text-slate-600">Catégorie {driver.permit_category}</span>}
        </InfoRow>
        <InfoRow icon={<CalendarIcon className="h-4 w-4" />} label="Fin de validité">
          {driver.permit_expiry ? (
            <>
              <span className="font-medium tabular-nums text-slate-900">{formatDate(driver.permit_expiry)}</span>
              {validity && <span className="block text-slate-600">{validity.label}</span>}
            </>
          ) : (
            <Missing>Non renseignée</Missing>
          )}
        </InfoRow>
        <InfoRow icon={<RouteIcon className="h-4 w-4" />} label="Missions">
          <span className="font-medium tabular-nums text-slate-900">{driver.missions_count ? plural(driver.missions_count, 'mission') : 'Aucune mission'}</span>
          {driver.last_mission_at && (
            <span className="block text-slate-600">
              Dernière le <time dateTime={driver.last_mission_at} className="tabular-nums">{formatDateTime(driver.last_mission_at)}</time>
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

function VehicleSection({ driver, canAssign, onAssign }) {
  const vehicle = driver.vehicle;
  const blocked = vehicle ? unassignBlockedReason(driver) : assignBlockedReason(driver);
  // Affectation antérieure à la règle « permis adapté au véhicule » : le serveur refusera ses sorties.
  const mismatch = vehicle ? permitMismatch(driver, vehicle.type) : null;
  return (
    <section aria-labelledby="vehicle-title" className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
        <h2 id="vehicle-title" className="text-base font-semibold text-slate-900">
          Véhicule
        </h2>
        {canAssign && vehicle && (
          <button
            type="button"
            onClick={onAssign}
            className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-100 sm:min-h-9 ${FOCUS_RING}`}
          >
            {blocked ? <LockIcon className="h-4 w-4 text-slate-500" /> : <UndoIcon className="h-4 w-4 text-red-600" />}
            {blocked ? 'Voir' : 'Retirer'}
          </button>
        )}
      </div>
      {vehicle ? (
        <div className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-start">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white" aria-hidden="true">
            <TruckIcon className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1 space-y-2">
            <OriginLink
              to={`/vehicles/${vehicle.id}`}
              className={`inline-flex min-h-11 items-center break-all rounded font-mono text-base font-semibold tracking-wide text-slate-900 hover:underline sm:min-h-6 ${FOCUS_RING}`}
            >
              {vehicle.plate_number}
            </OriginLink>
            <div className="flex flex-wrap items-center gap-2">
              {vehicle.type && <VehicleTypeBadge type={vehicle.type} />}
              {vehicle.status && <VehicleStatusBadge status={vehicle.status} />}
            </div>
            {mismatch && (
              <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-inset ring-red-600/20">
                <AlertIcon className="mt-0.5 h-4 w-4 text-red-700" />
                <span>
                  <span className="font-semibold">Permis non conforme.</span> {mismatch} Les sorties avec ce véhicule seront refusées : corrigez la
                  catégorie du permis ou affectez-lui un autre véhicule.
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
            <TruckIcon className="h-5 w-5" />
          </span>
          <p className="mt-3 text-sm font-medium text-slate-700">Aucun véhicule affecté</p>
          {blocked ? (
            <p className="mt-1 max-w-sm text-sm text-slate-500">{blocked}</p>
          ) : canAssign ? (
            <button type="button" onClick={onAssign} className={`${PRIMARY} mt-4`}>
              <UserPlusIcon className="h-4 w-4" />
              Affecter un véhicule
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
    <div role="status" aria-busy="true" aria-label="Chargement du chauffeur" className="mx-auto max-w-6xl">
      <span className="sr-only">Chargement du chauffeur…</span>
      <div aria-hidden="true">
        <div className={`h-4 w-40 ${bar}`} />
        <div className="mt-4 flex items-center gap-4">
          <div className="h-14 w-14 rounded-full bg-slate-200 motion-safe:animate-pulse" />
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
