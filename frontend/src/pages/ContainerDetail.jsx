import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  useCancelContainerExit,
  useCancelContainerProcessing,
  useContainer,
  useDeleteContainer,
  useMarkContainerTreated,
  useReturnContainer,
} from '../hooks/useContainers';
import ExitContainerDialog from '../components/exits/ExitContainerDialog';
import ExitDocumentsCard from '../components/exits/ExitDocumentsCard';
import ConfirmStepDialog from '../components/exits/ConfirmStepDialog';
import MovementHistory from '../components/history/MovementHistory';
import { dwellCaption } from '../utils/containerHistory';
import { useHereAsReturn, useOrigin } from '../hooks/useReturnTo';
import OriginLink from '../components/OriginLink';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import StatusBadge from '../components/StatusBadge';
import ConfirmDialog from '../components/ConfirmDialog';
import ReasonDialog from '../components/ReasonDialog';
import CopyButton from '../components/CopyButton';
import ContainerNotFound from '../components/ContainerNotFound';
import { ContainerCategoryBadge, ContainerStateLabel, ContainerTypeTag, ProcessingBadge } from '../components/ContainerBadges';
import { arrivalOf, historyBeyondArrival, processingStatus } from '../utils/containerTypes';
import {
  ArrowInIcon,
  ArrowLeftIcon,
  ArrowOutIcon,
  CheckIcon,
  ClockIcon,
  ContainerIcon,
  DocumentIcon,
  GaugeIcon,
  LockIcon,
  PackageIcon,
  PencilIcon,
  TrashIcon,
  UndoIcon,
} from '../components/icons';
import Breadcrumbs from '../components/Breadcrumbs';
import { CONTAINER_CATEGORY_LABELS, CONTAINER_STATE_LABELS } from '../utils/containerTypes';
import { canEditContainer } from '../utils/containerAccess';
import { formatDate, formatDateTime } from '../utils/date';
import { formatDuration } from '../utils/duration';
import { readId } from '../utils/listParams';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${FOCUS_RING}`;
const OUTLINE = `${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
const PRIMARY = `${BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:bg-slate-950 disabled:cursor-not-allowed disabled:opacity-70`;

const longDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'Africa/Douala' });
const plural = (count, singular, pluralForm) => (count > 1 ? pluralForm : singular);

export default function ContainerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  // Retour à la page d'origine (liste filtrée, autre fiche, notifications…), sinon à la liste.
  const origin = useOrigin('/containers');
  const validId = readId(id);
  // Formulaire ouvert d'ici (Modifier) : « Annuler » y ramène.
  const here = useHereAsReturn();

  const { can, user } = useAuth();
  const { showToast } = useToast();
  const { data: container, isLoading, isError, error, refetch } = useContainer(validId);
  const { t } = useTranslation('exits');
  const cancelProcessing = useCancelContainerProcessing();
  const cancelExit = useCancelContainerExit();
  const markTreated = useMarkContainerTreated();
  const returnToYard = useReturnContainer();
  const deleteContainer = useDeleteContainer();
  // Sortie : destination, motif, véhicule et chauffeur dans une fenêtre, qui émet le bon de sortie.
  const [exitOpen, setExitOpen] = useState(false);
  const [treatOpen, setTreatOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [cancelExitOpen, setCancelExitOpen] = useState(false);
  const [treatError, setTreatError] = useState(null);
  const [returnError, setReturnError] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [cancelOpen, setCancelOpen] = useState(false);

  const backLink = (
    <Link to={origin.to} state={origin.state} className={`${OUTLINE} col-span-2`}>
      <ArrowLeftIcon className="h-4 w-4" />
      {origin.label}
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
  // Suite possible selon l'étape : sur le parc (en attente, ou revenu en cours) → sortie ; sorti sans être traité
  // (en cours, dernier mouvement = sortie) → marquer traité, enregistrer le retour ou annuler la sortie ; traité →
  // annuler le traitement. Le serveur reste juge de chaque transition.
  const status = processingStatus(container);
  const isOut = container.last_movement_type === 'OUT';
  const mayProcess = can('containers:process');
  const canExit = mayProcess && (status === 'en_attente' || (status === 'en_cours' && !isOut));
  const canTreat = mayProcess && status === 'en_cours' && isOut;
  const canUnprocess = container.is_processed && can('containers:unprocess');
  const canCancelExit = status === 'en_cours' && isOut && can('containers:unprocess');
  // Le serveur refuse d'annuler le traitement d'un conteneur dont le booking est supprimé.
  const unprocessBlocked = Boolean(container.booking?.deleted_at);
  const canEdit = canEditContainer(can, user, container);
  const canDelete = can('containers:delete');
  // Le serveur refuse de perdre un historique : on le dit avant, bouton désactivé. L'arrivée seule, créée avec le
  // conteneur, part avec lui : seule une sortie (ou un retour) fait un historique à conserver.
  const history = historyBeyondArrival(movements);
  const deleteBlocked = history.length > 0;
  const deleteReason = `Suppression impossible : l'historique de ce conteneur contient ${history.length} ${plural(history.length, 'mouvement', 'mouvements')} après son arrivée.`;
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
        // Retour à la page d'origine (filtres compris) ; elle ne le montre plus.
        navigate(origin.to, { replace: true, state: origin.state });
      },
      onError: (err) => setDeleteError(err.message || 'Suppression impossible.'),
    });
  }

  function openCancel() {
    cancelProcessing.reset();
    setCancelOpen(true);
  }

  function confirmTreat() {
    setTreatError(null);
    markTreated.mutate(
      { id: container.id, ...statsVariables },
      { onSuccess: () => setTreatOpen(false), onError: (err) => setTreatError(err?.message || t('errors.treat')) }
    );
  }

  function confirmReturn() {
    setReturnError(null);
    returnToYard.mutate(
      { id: container.id, data: {} },
      { onSuccess: () => setReturnOpen(false), onError: (err) => setReturnError(err?.message || t('errors.return')) }
    );
  }

  function openCancelExit() {
    cancelExit.reset();
    setCancelExitOpen(true);
  }

  function confirmCancel(reason) {
    cancelProcessing.mutate({ id: container.id, reason, ...statsVariables }, { onSuccess: () => setCancelOpen(false) });
  }

  return (
    <div className="mx-auto max-w-6xl">
      <Breadcrumbs items={[{ label: 'Conteneurs', to: origin.listHref }, { label: number, className: 'break-all font-mono' }]} />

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
            {canExit && (
              <button type="button" onClick={() => setExitOpen(true)} className={`${PRIMARY} col-span-2`}>
                <ArrowOutIcon className="h-4 w-4" />
                {status === 'en_attente' ? t('actions.exit') : t('actions.newExit')}
              </button>
            )}
            {canTreat && (
              <button
                type="button"
                onClick={() => {
                  setTreatError(null);
                  setTreatOpen(true);
                }}
                className={`${PRIMARY} col-span-2`}
              >
                <CheckIcon className="h-4 w-4" />
                {t('actions.markTreated')}
              </button>
            )}
            {canTreat && (
              <button
                type="button"
                onClick={() => {
                  setReturnError(null);
                  setReturnOpen(true);
                }}
                className={`${OUTLINE} col-span-2`}
              >
                <ArrowInIcon className="h-4 w-4" />
                {t('actions.return')}
              </button>
            )}
            {canCancelExit && (
              <button
                type="button"
                onClick={openCancelExit}
                disabled={unprocessBlocked}
                aria-describedby={unprocessBlocked ? 'unprocess-blocked' : undefined}
                className={`${BUTTON} col-span-2 border border-amber-300 bg-white text-amber-800 hover:bg-amber-50 focus-visible:ring-amber-500 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-500 disabled:hover:bg-white`}
              >
                <UndoIcon className="h-4 w-4" />
                {t('actions.cancelExit')}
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
                className={`${canExit || canTreat ? OUTLINE : PRIMARY} ${canDelete ? '' : 'col-span-2'}`}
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
          {(canUnprocess || canCancelExit) && unprocessBlocked && (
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
        <InfoCard container={container} arrivalAt={arrivalOf(container, movements)} />
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Attachment container={container} />
          <ExitDocumentsCard containerId={container.id} canShare={mayProcess} />
          <MovementHistory container={container} canShare={mayProcess} />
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
        description={`Le conteneur ${number} redeviendra « à traiter ». Son mouvement d’entrée sera marqué annulé et restera dans l’historique ; la mission du véhicule, s’il y en a une, est annulée.`}
        label="Motif de l’annulation"
        confirmLabel="Annuler le traitement"
        loading={cancelProcessing.isPending}
        error={cancelProcessing.error?.message ?? null}
        onConfirm={confirmCancel}
        onCancel={() => setCancelOpen(false)}
      />

      <ExitContainerDialog open={exitOpen} container={container} bookingId={statsVariables.bookingId} canShare={mayProcess} canAssign={can('vehicles:assign')} onClose={() => setExitOpen(false)} />

      <ConfirmStepDialog
        open={treatOpen}
        title={t('treatDialog.title', { number })}
        description={t('treatDialog.description')}
        confirmLabel={t('treatDialog.confirm')}
        loadingLabel={t('treatDialog.confirming')}
        cancelLabel={t('returnDialog.back')}
        loading={markTreated.isPending}
        error={treatError}
        onConfirm={confirmTreat}
        onCancel={() => setTreatOpen(false)}
      />

      <ConfirmStepDialog
        open={returnOpen}
        title={t('returnDialog.title', { number })}
        description={t('returnDialog.description')}
        confirmLabel={t('returnDialog.confirm')}
        loadingLabel={t('returnDialog.confirming')}
        cancelLabel={t('returnDialog.back')}
        loading={returnToYard.isPending}
        error={returnError}
        onConfirm={confirmReturn}
        onCancel={() => setReturnOpen(false)}
      />

      <ReasonDialog
        open={cancelExitOpen}
        title={t('cancelExit.title')}
        description={t('cancelExit.description', { number })}
        label={t('cancelExit.label')}
        confirmLabel={t('cancelExit.confirm')}
        loading={cancelExit.isPending}
        error={cancelExit.error?.message ?? null}
        onConfirm={(reason) => cancelExit.mutate({ id: container.id, reason }, { onSuccess: () => setCancelExitOpen(false) })}
        onCancel={() => setCancelExitOpen(false)}
      />
    </div>
  );
}

function InfoCard({ container, arrivalAt }) {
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
        <InfoRow icon={<ClockIcon className="h-4 w-4" />} label="Arrivée sur le parc">
          {arrivalAt ? (
            <time dateTime={arrivalAt} className="font-medium tabular-nums text-slate-900">
              {formatDateTime(arrivalAt)}
            </time>
          ) : (
            <Missing>Non renseignée</Missing>
          )}
        </InfoRow>
        <DwellRow dwell={container.dwell} />
        <InfoRow icon={<CheckIcon className="h-4 w-4" />} label="Traitement">
          {processingStatus(container) === 'en_cours' ? (
            // Sorti sans être traité : on dit où il en est, avec la date de sa sortie quand elle est connue.
            <span className="font-medium text-slate-900">
              En cours
              {container.departure_datetime && (
                <>
                  {' '}
                  · sorti le{' '}
                  <time dateTime={container.departure_datetime} className="tabular-nums">
                    {formatDateTime(container.departure_datetime)}
                  </time>
                </>
              )}
            </span>
          ) : container.is_processed && container.departure_datetime ? (
            <time dateTime={container.departure_datetime} className="font-medium tabular-nums text-slate-900">
              {formatDateTime(container.departure_datetime)}
            </time>
          ) : container.is_processed ? (
            // Traité sans date enregistrée : on ne le présente jamais comme « en attente ».
            <span className="font-medium text-slate-900">Traité (date non enregistrée)</span>
          ) : (
            <Missing>Sur le parc, en attente de traitement</Missing>
          )}
        </InfoRow>
      </dl>
    </aside>
  );
}

/**
 * Temps de séjour (KPI) : du premier IN au dernier OUT. Court tant que le conteneur est sur le parc,
 * provisoire s'il est sorti sans être traité, définitif une fois traité. Calculé par le serveur.
 */
function DwellRow({ dwell }) {
  const { t, i18n } = useTranslation('history');
  return (
    <InfoRow icon={<GaugeIcon className="h-4 w-4" />} label={t('dwell.label')}>
      {dwell ? (
        <span className="block text-lg font-semibold tabular-nums tracking-tight text-slate-900">{formatDuration(dwell.minutes, i18n.language)}</span>
      ) : null}
      <span className={`block ${dwell ? 'text-slate-600' : 'text-slate-500'}`}>{dwellCaption(dwell, t)}</span>
      {dwell?.reconstructed && <span className="mt-1 block text-xs text-slate-500">{t('dwell.reconstructed')}</span>}
      <span className="mt-1 block text-xs text-slate-500">{t('dwell.definition')}</span>
    </InfoRow>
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
                <OriginLink
                  to={`/bookings/${booking.id}`}
                  className={`inline-flex min-h-11 items-center rounded font-mono text-base font-semibold text-slate-900 hover:underline sm:min-h-6 ${FOCUS_RING}`}
                >
                  {booking.booking_number}
                </OriginLink>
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
          <OriginLink
            to={`/clients/${party.id}`}
            className={`inline-flex min-h-11 items-center break-words rounded text-base font-semibold text-slate-900 hover:underline sm:min-h-6 ${FOCUS_RING}`}
          >
            {party.name}
          </OriginLink>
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
