import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useCancelContainerProcessing, useContainer, useDeleteContainer, useMarkContainerProcessed } from '../hooks/useContainers';
import { useHereAsReturn } from '../hooks/useReturnTo';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import StatusBadge from '../components/StatusBadge';
import ConfirmDialog from '../components/ConfirmDialog';
import ReasonDialog from '../components/ReasonDialog';
import CopyButton from '../components/CopyButton';
import ContainerNotFound from '../components/ContainerNotFound';
import { ContainerCategoryBadge, ContainerStateLabel, ContainerTypeTag, ProcessingBadge } from '../components/ContainerBadges';
import {
  ArrowInIcon,
  ArrowLeftIcon,
  ArrowOutIcon,
  CheckIcon,
  ClockIcon,
  ContainerIcon,
  DocumentIcon,
  LockIcon,
  PackageIcon,
  PencilIcon,
  TrashIcon,
  TruckIcon,
  UndoIcon,
  UserIcon,
} from '../components/icons';
import { CONTAINER_CATEGORY_LABELS, CONTAINER_STATE_LABELS } from '../utils/containerTypes';
import { canEditContainer } from '../utils/containerAccess';
import { formatDate, formatDateTime } from '../utils/date';
import { readId } from '../utils/listParams';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${FOCUS_RING}`;
const OUTLINE = `${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
const PRIMARY = `${BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:bg-slate-950 disabled:cursor-not-allowed disabled:opacity-70`;

const longDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'Africa/Douala' });
const plural = (count, singular, pluralForm) => (count > 1 ? pluralForm : singular);

/** Liste d'origine transmise par la liste (filtres compris) ; jamais une adresse externe. */
function listOrigin(from) {
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/containers';
}

export default function ContainerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const backTo = listOrigin(location.state?.from);
  const backState = location.state?.fromState ?? null;
  // Ouverte depuis la fiche d'un booking : on y retourne, et on le dit.
  const fromBooking = backTo.startsWith('/bookings/');
  const listHref = fromBooking ? '/containers' : backTo;
  const validId = readId(id);
  // Formulaire ouvert d'ici (Modifier) : « Annuler » y ramène.
  const here = useHereAsReturn();

  const { can, user } = useAuth();
  const { showToast } = useToast();
  const { data: container, isLoading, isError, error, refetch } = useContainer(validId);
  const markProcessed = useMarkContainerProcessed();
  const cancelProcessing = useCancelContainerProcessing();
  const deleteContainer = useDeleteContainer();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [cancelOpen, setCancelOpen] = useState(false);

  const backLink = (
    <Link to={backTo} state={backState} className={`${OUTLINE} col-span-2`}>
      <ArrowLeftIcon className="h-4 w-4" />
      {fromBooking ? 'Retour au booking' : 'Retour à la liste'}
    </Link>
  );

  if (!validId || (isError && error?.status === 404)) return <ContainerNotFound backLink={backLink} />;

  if (isError) {
    return (
      <div className="mx-auto max-w-6xl">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="text-lg font-semibold text-red-800">Impossible de charger ce conteneur</h1>
          <p role="alert" className="mt-1 text-sm text-red-700">
            {error?.message || 'Impossible de charger ce conteneur.'}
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

  if (isLoading || !container) return <DetailSkeleton />;

  const number = container.container_number;
  const movements = container.movements ?? [];
  const canProcess = !container.is_processed && can('containers:process');
  const canUnprocess = container.is_processed && can('containers:unprocess');
  // Le serveur refuse d'annuler le traitement d'un conteneur dont le booking est supprimé.
  const unprocessBlocked = Boolean(container.booking?.deleted_at);
  const canEdit = canEditContainer(can, user, container);
  const canDelete = can('containers:delete');
  // Le serveur refuse de perdre un historique : on le dit avant, bouton désactivé.
  const deleteBlocked = movements.length > 0;
  const deleteReason = `Suppression impossible : ce conteneur a ${movements.length} ${plural(movements.length, 'mouvement', 'mouvements')} dans son historique.`;
  const processing = markProcessed.isPending;
  const statsVariables = { bookingId: container.booking_id, type: container.type };

  function openDelete() {
    setDeleteError(null);
    setConfirmDelete(true);
  }

  function confirmDeletion() {
    setDeleteError(null);
    deleteContainer.mutate(container.id, {
      onSuccess: () => {
        showToast(`Conteneur « ${number} » supprimé.`);
        // Retour à la liste d'origine (filtres compris) ; elle ne le montre plus.
        navigate(backTo, { replace: true, state: backState });
      },
      onError: (err) => setDeleteError(err.message || 'Suppression impossible.'),
    });
  }

  function openCancel() {
    cancelProcessing.reset();
    setCancelOpen(true);
  }

  function confirmCancel(reason) {
    cancelProcessing.mutate({ id: container.id, reason, ...statsVariables }, { onSuccess: () => setCancelOpen(false) });
  }

  return (
    <div className="mx-auto max-w-6xl">
      <nav aria-label="Fil d'Ariane" className="text-sm">
        <Link to={listHref} className={`inline-flex min-h-6 items-center rounded text-slate-500 hover:text-slate-900 hover:underline ${FOCUS_RING}`}>
          Conteneurs
        </Link>
        <span className="mx-2 text-slate-400" aria-hidden="true">
          /
        </span>
        <span className="break-all font-mono text-slate-700" aria-current="page">
          {number}
        </span>
      </nav>

      <header className="mt-3 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <span
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-800 to-slate-950 text-white shadow-sm"
            aria-hidden="true"
          >
            <ContainerIcon className="h-7 w-7" />
          </span>
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1">
              <h1 className="break-all font-mono text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{number}</h1>
              <CopyButton compact text={number} label={`Copier le numéro ${number}`} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <ContainerTypeTag type={container.type} />
              <ContainerStateLabel state={container.state} />
              <ContainerCategoryBadge category={container.category} />
              <ProcessingBadge container={container} />
            </div>
            {container.created_at && (
              <p className="mt-2 text-xs text-slate-500">Enregistré le {longDate.format(new Date(container.created_at))}</p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2 lg:items-end">
          {/* Mobile : « Retour » et l'action principale sur toute la largeur, les autres deux par deux. */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
            {backLink}
            {canProcess && (
              <button
                type="button"
                onClick={() => markProcessed.mutate({ id: container.id, data: {}, ...statsVariables })}
                disabled={processing}
                className={`${PRIMARY} col-span-2`}
              >
                {processing ? (
                  <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white motion-safe:animate-spin" aria-hidden="true" />
                ) : (
                  <CheckIcon className="h-4 w-4" />
                )}
                {processing ? 'Traitement…' : 'Marquer traité'}
              </button>
            )}
            {canUnprocess && (
              <button
                type="button"
                onClick={openCancel}
                disabled={unprocessBlocked}
                aria-describedby={unprocessBlocked ? 'unprocess-blocked' : undefined}
                className={`${BUTTON} col-span-2 border border-amber-300 bg-white text-amber-800 hover:bg-amber-50 focus-visible:ring-amber-500 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-500 disabled:hover:bg-white`}
              >
                <UndoIcon className="h-4 w-4" />
                Annuler le traitement
              </button>
            )}
            {canEdit && (
              <Link
                to={`/containers/${container.id}/edit`}
                state={{ from: location.state?.from, fromState: location.state?.fromState, returnTo: here }}
                // Une seule action principale par écran : Modifier l'est quand il n'y a rien à traiter.
                className={`${canProcess ? OUTLINE : PRIMARY} ${canDelete ? '' : 'col-span-2'}`}
              >
                <PencilIcon className="h-4 w-4" />
                Modifier
              </Link>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={openDelete}
                disabled={deleteBlocked}
                aria-describedby={deleteBlocked ? 'delete-blocked' : undefined}
                className={`${BUTTON} border border-red-200 bg-white text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-500 disabled:hover:bg-white ${canEdit ? '' : 'col-span-2'}`}
              >
                <TrashIcon className="h-4 w-4" />
                Supprimer
              </button>
            )}
          </div>
          {canUnprocess && unprocessBlocked && (
            <p id="unprocess-blocked" className="text-xs text-slate-600 lg:max-w-sm lg:text-right">
              <LockIcon className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle" />
              Annulation impossible : le booking de ce conteneur a été supprimé.
            </p>
          )}
          {canDelete && deleteBlocked && (
            <p id="delete-blocked" className="text-xs text-slate-600 lg:max-w-sm lg:text-right">
              <LockIcon className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px align-middle" />
              {deleteReason}
            </p>
          )}
        </div>
      </header>

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-3">
        <InfoCard container={container} />
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Attachment container={container} />
          <MovementHistory movements={movements} />
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Supprimer ce conteneur ?"
        message={`Le conteneur « ${number} » (${container.type}) sera définitivement supprimé. Un conteneur lié à une vente ne peut pas l'être.`}
        confirmLabel="Supprimer"
        loading={deleteContainer.isPending}
        error={deleteError}
        onConfirm={confirmDeletion}
        onCancel={() => setConfirmDelete(false)}
      />

      <ReasonDialog
        open={cancelOpen}
        title="Annuler le traitement ?"
        description={`Le conteneur ${number} redeviendra « à traiter ». Son mouvement d’entrée sera marqué annulé et restera dans l’historique.`}
        label="Motif de l’annulation"
        confirmLabel="Annuler le traitement"
        loading={cancelProcessing.isPending}
        error={cancelProcessing.error?.message ?? null}
        onConfirm={confirmCancel}
        onCancel={() => setCancelOpen(false)}
      />
    </div>
  );
}

function InfoCard({ container }) {
  return (
    <aside aria-labelledby="container-info-title" className="rounded-xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-6">
      <h2 id="container-info-title" className="border-b border-slate-100 px-5 py-4 text-base font-semibold text-slate-900">
        Informations
      </h2>
      <dl className="divide-y divide-slate-100">
        <InfoRow icon={<ContainerIcon className="h-4 w-4" />} label="Type et état">
          <span className="font-medium text-slate-900">
            {container.type} · {CONTAINER_STATE_LABELS[container.state] ?? container.state}
          </span>
          <span className="block text-slate-600">{CONTAINER_CATEGORY_LABELS[container.category] ?? 'Standard'}</span>
        </InfoRow>
        <InfoRow icon={<PackageIcon className="h-4 w-4" />} label="Marchandise">
          {container.merchandise ? (
            <span className="break-words font-medium text-slate-900">{container.merchandise}</span>
          ) : (
            <Missing>Non renseignée</Missing>
          )}
        </InfoRow>
        <InfoRow icon={<ClockIcon className="h-4 w-4" />} label="Arrivée">
          {container.arrival_datetime ? (
            <time dateTime={container.arrival_datetime} className="font-medium tabular-nums text-slate-900">
              {formatDateTime(container.arrival_datetime)}
            </time>
          ) : (
            <Missing>Non renseignée</Missing>
          )}
        </InfoRow>
        <InfoRow icon={<CheckIcon className="h-4 w-4" />} label="Traitement">
          {container.is_processed && container.departure_datetime ? (
            <time dateTime={container.departure_datetime} className="font-medium tabular-nums text-slate-900">
              {formatDateTime(container.departure_datetime)}
            </time>
          ) : (
            <Missing>En attente de traitement</Missing>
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

function Attachment({ container }) {
  const { booking, client, consignee } = container;
  // Expéditeur : le client du conteneur, sinon celui du booking (cas courant), signalé comme tel.
  const bookingClient = !client && booking?.client_id && !booking.deleted_at ? { id: booking.client_id, name: booking.client_name } : null;
  return (
    <section aria-labelledby="attachment-title" className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <h2 id="attachment-title" className="border-b border-slate-100 px-5 py-4 text-base font-semibold text-slate-900">
        Rattachement
      </h2>
      <div className="grid gap-px overflow-hidden rounded-b-xl bg-slate-100 md:grid-cols-3">
        <div className="bg-white px-5 py-4">
          <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
            <DocumentIcon className="h-4 w-4" />
            Booking
          </p>
          {!booking ? (
            <p className="mt-2 text-sm text-slate-500">Aucun booking</p>
          ) : booking.deleted_at ? (
            <div className="mt-2">
              <p className="font-mono text-sm font-medium text-slate-700">{booking.booking_number}</p>
              <p className="mt-1 text-sm text-red-700">Ce booking a été supprimé.</p>
            </div>
          ) : (
            <div className="mt-2 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/bookings/${booking.id}`}
                  className={`inline-flex min-h-11 items-center rounded font-mono text-base font-semibold text-slate-900 hover:underline sm:min-h-6 ${FOCUS_RING}`}
                >
                  {booking.booking_number}
                </Link>
                {booking.status && <StatusBadge status={booking.status} />}
              </div>
              <p className="text-sm text-slate-700">{booking.shipping_company}</p>
              {booking.start_date && (
                <p className="text-xs tabular-nums text-slate-500">
                  {formatDate(booking.start_date)} → {formatDate(booking.end_date)}
                </p>
              )}
            </div>
          )}
        </div>
        <PartyCell
          icon={<ArrowOutIcon className="h-4 w-4" />}
          title="Expéditeur"
          party={client ?? bookingClient}
          note={bookingClient ? 'Client du booking' : null}
          empty="Aucun expéditeur rattaché"
        />
        <PartyCell
          icon={<ArrowInIcon className="h-4 w-4" />}
          title="Destinataire"
          party={consignee}
          empty="Aucun destinataire renseigné"
        />
      </div>
    </section>
  );
}

/** Client expéditeur ou destinataire : nom (lien vers sa fiche) et code, ou l'absence en clair. */
function PartyCell({ icon, title, party, note = null, empty }) {
  return (
    <div className="bg-white px-5 py-4">
      <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
        {icon}
        {title}
      </p>
      {party ? (
        <div className="mt-2 space-y-1">
          <Link
            to={`/clients/${party.id}`}
            className={`inline-flex min-h-11 items-center break-words rounded text-base font-semibold text-slate-900 hover:underline sm:min-h-6 ${FOCUS_RING}`}
          >
            {party.name}
          </Link>
          {note ? (
            <span className="block text-xs text-slate-500">{note}</span>
          ) : (
            party.code && (
              <span className="block w-fit rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200">
                {party.code}
              </span>
            )
          )}
        </div>
      ) : (
        <p className="mt-2 text-sm text-slate-500">{empty}</p>
      )}
    </div>
  );
}

const MOVEMENT_LABELS = { IN: 'Entrée', OUT: 'Sortie' };

function MovementHistory({ movements }) {
  const total = movements.length;
  return (
    <section aria-labelledby="history-title" className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 id="history-title" className="text-base font-semibold text-slate-900">
          Historique des mouvements
        </h2>
        <p className="text-sm tabular-nums text-slate-500" aria-live="polite">
          {total} {plural(total, 'mouvement', 'mouvements')}
        </p>
      </div>
      {total === 0 ? (
        <div className="flex flex-col items-center px-6 py-10 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
            <ClockIcon className="h-5 w-5" />
          </span>
          <p className="mt-3 text-sm font-medium text-slate-700">Aucun mouvement pour l’instant</p>
          <p className="mt-1 max-w-sm text-sm text-slate-500">L’entrée est enregistrée automatiquement quand le conteneur est marqué traité.</p>
        </div>
      ) : (
        <ol aria-label="Mouvements" className="px-5 py-5">
          {movements.map((movement, index) => (
            <MovementItem key={movement.id} movement={movement} last={index === total - 1} />
          ))}
        </ol>
      )}
    </section>
  );
}

function MovementItem({ movement, last }) {
  const cancelled = Boolean(movement.cancelled_at);
  const isOut = movement.movement_type === 'OUT';
  const MovementIcon = cancelled ? UndoIcon : isOut ? ArrowOutIcon : ArrowInIcon;
  const iconTone = cancelled ? 'bg-slate-100 text-slate-500 ring-slate-200' : isOut ? 'bg-sky-50 text-sky-700 ring-sky-200' : 'bg-green-50 text-green-700 ring-green-200';

  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      {/* Fil de la chronologie, jusqu'au mouvement suivant. */}
      {!last && <span className="absolute left-[1.125rem] top-10 h-[calc(100%-2.5rem)] w-px bg-slate-200" aria-hidden="true" />}
      <span className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full ring-1 ring-inset ${iconTone}`} aria-hidden="true">
        <MovementIcon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className={`text-sm font-semibold ${cancelled ? 'text-slate-500 line-through decoration-slate-400' : 'text-slate-900'}`}>
            {MOVEMENT_LABELS[movement.movement_type] ?? movement.movement_type}
            {movement.movement_type === 'IN' && <span className="font-normal"> · traitement</span>}
          </p>
          {cancelled && (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">Annulé</span>
          )}
          <time dateTime={movement.movement_datetime} className="text-sm tabular-nums text-slate-600">
            {formatDateTime(movement.movement_datetime)}
          </time>
        </div>
        <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          <span className="flex items-center gap-1.5">
            <UserIcon className="h-3.5 w-3.5 text-slate-500" />
            {movement.user_full_name ? `par ${movement.user_full_name}` : 'Auteur non enregistré'}
          </span>
          {movement.vehicle_plate && (
            <span className="flex items-center gap-1.5">
              <TruckIcon className="h-3.5 w-3.5 text-slate-500" />
              <span className="font-mono">{movement.vehicle_plate}</span>
            </span>
          )}
          {movement.driver_name && (
            <span className="flex items-center gap-1.5">
              <UserIcon className="h-3.5 w-3.5 text-slate-500" />
              Chauffeur : {movement.driver_name}
            </span>
          )}
        </p>
        {cancelled && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-sm">
            <p className="text-amber-900">
              Annulé le <span className="tabular-nums">{formatDateTime(movement.cancelled_at)}</span>
              {movement.cancelled_by_full_name && <> par {movement.cancelled_by_full_name}</>}
            </p>
            {movement.cancel_reason && <p className="mt-1 break-words text-slate-700">« {movement.cancel_reason} »</p>}
          </div>
        )}
      </div>
    </li>
  );
}

// Squelette à la forme de la page : rien ne saute à l'arrivée des données.
function DetailSkeleton() {
  const bar = 'rounded bg-slate-200 motion-safe:animate-pulse';
  return (
    <div role="status" aria-busy="true" aria-label="Chargement du conteneur" className="mx-auto max-w-6xl">
      <span className="sr-only">Chargement du conteneur…</span>
      <div aria-hidden="true">
        <div className={`h-4 w-40 ${bar}`} />
        <div className="mt-4 flex items-center gap-4">
          <div className="h-14 w-14 rounded-2xl bg-slate-200 motion-safe:animate-pulse" />
          <div className="space-y-2">
            <div className={`h-7 w-56 ${bar}`} />
            <div className={`h-5 w-72 ${bar}`} />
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
