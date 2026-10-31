import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useBookingStats, useDeleteBooking } from '../hooks/useBookings';
import { useCancelContainerProcessing, useContainers } from '../hooks/useContainers';
import ExitContainerDialog from '../components/exits/ExitContainerDialog';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ArrowLeftIcon, ArrowOutIcon, ClockIcon, ContainerIcon, DocumentIcon, EyeIcon, LockIcon, PencilIcon, PlusIcon, TrashIcon, UndoIcon } from '../components/icons';
import Breadcrumbs from '../components/Breadcrumbs';
import CardAction from '../components/CardAction';
import CardRow from '../components/CardRow';
import { ContainerCategoryBadge, ContainerStateLabel, ContainerTypeTag, ProcessingBadge } from '../components/ContainerBadges';
import { processingStatus } from '../utils/containerTypes';
import ReasonDialog from '../components/ReasonDialog';
import ConfirmDialog from '../components/ConfirmDialog';
import NotFound from '../components/NotFound';
import Pagination from '../components/Pagination';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import Table from '../components/Table';
import Loader from '../components/Loader';
import { formatDate, formatDateTime } from '../utils/date';
import { readId } from '../utils/listParams';
import { useHereAsReturn, useOrigin } from '../hooks/useReturnTo';
import OriginLink from '../components/OriginLink';
import RelatedFiles from '../components/billing/RelatedFiles';
import { useListParams } from '../hooks/useListParams';
import {
  CONTAINER_STATE_OPTIONS,
  CONTAINER_TYPE_OPTIONS,
  PROCESSING_STATUS_OPTIONS,
} from '../utils/containerTypes';

const CONTAINERS_PAGE_SIZE = 10;

// Filtres de la section Conteneurs (appliqués par l'API à tous les conteneurs du booking).
const CONTAINER_FILTERS = [
  { key: 'type', label: 'Type', options: CONTAINER_TYPE_OPTIONS },
  { key: 'state', label: 'État', options: CONTAINER_STATE_OPTIONS },
  { key: 'status', label: 'Statut', options: PROCESSING_STATUS_OPTIONS },
];

// Filtres et page dans l'URL de la fiche : retrouvés au retour d'un formulaire
// (ex. « Ajouter un conteneur » puis Annuler) ou du bouton « précédent ».
function readContainerFilters(searchParams) {
  const filters = {};
  CONTAINER_FILTERS.forEach(({ key, options }) => {
    const value = searchParams.get(key);
    filters[key] = options.some((option) => option.value === value) ? value : '';
  });
  const page = Number(searchParams.get('page'));
  return { ...filters, page: Number.isInteger(page) && page > 0 ? page : 1 };
}

/** Filtres de l'écran → paramètres de GET /containers (le statut du cycle de vie passe tel quel). */
function containerQuery(filters) {
  return {
    ...(filters.type && { type: filters.type }),
    ...(filters.state && { state: filters.state }),
    ...(filters.status && { status: filters.status }),
  };
}

const plural = (count, singular, pluralForm) => (count > 1 ? pluralForm : singular);
const days = (count) => `${count} ${plural(count, 'jour', 'jours')}`;

// Alertes de la fiche (role="alert"), chacune avec son explication.
const ALERTS = [
  {
    key: 'is_late',
    text: ({ booking, total }) =>
      `En retard de ${days(booking.days_late)} : ${total.solde} ${plural(total.solde, 'conteneur reste', 'conteneurs restent')} à enlever`,
    tone: 'border-red-200 bg-red-50 text-red-700',
  },
  {
    key: 'is_over_planned',
    text: ({ total }) =>
      `${total.attached} conteneurs rattachés pour ${total.qte_bk} prévus : vérifiez le nombre prévu (aucun conteneur n’a été détaché)`,
    tone: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  { key: 'is_almost_done', text: () => 'presque terminé', tone: 'border-amber-200 bg-amber-50 text-amber-800' },
  { key: 'is_empty', text: () => 'aucun conteneur rattaché', tone: 'border-slate-200 bg-slate-100 text-slate-700' },
];


// Par type : conteneurs réellement rattachés au booking (la quantité prévue est globale).
const DETAIL_COLUMNS = [
  { key: 'type', label: 'Type' },
  { key: 'qte_bk', label: 'Rattachés' },
  { key: 'qte_enl', label: 'Enlevés' },
  { key: 'solde', label: 'À enlever' },
  { key: 'pct', label: '%', render: (row) => `${row.pct}%` },
];

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${FOCUS_RING}`;

function WarningIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495ZM10 6a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6Zm0 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export default function BookingDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  // Retour à la page d'origine (liste filtrée, fiche client, notifications…), sinon à la liste.
  const origin = useOrigin('/bookings');
  const validId = readId(id);
  // Formulaires ouverts d'ici (Modifier, Ajouter un conteneur) : « Annuler » y ramène.
  const here = useHereAsReturn();

  const { data: stats, isLoading, isError, error, refetch } = useBookingStats(validId);
  const deleteBooking = useDeleteBooking();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  // Actions affichées selon les droits ; le serveur refuse de toute façon (403).
  const { can } = useAuth();
  const canUpdate = can('bookings:update');
  const canDelete = can('bookings:delete');
  const canCreateContainer = can('containers:create');
  const canOpenFile = can('billing:create');
  const { t: tBilling } = useTranslation('billing');
  const { showToast } = useToast();

  const backLink = (
    <Link to={origin.to} state={origin.state} className={`${BUTTON} col-span-2 border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
      <ArrowLeftIcon className="h-4 w-4" />
      {origin.label}
    </Link>
  );

  if (!validId || (isError && error?.status === 404)) {
    return <NotFound title="Booking introuvable" message="Ce booking n'existe pas ou a été supprimé." backLink={backLink} />;
  }

  if (isError) {
    return (
      <div className="mx-auto max-w-6xl rounded-xl border border-red-200 bg-red-50 p-6 text-center">
        <h1 className="text-lg font-semibold text-red-800">Impossible de charger ce booking</h1>
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error?.message || 'Impossible de charger le booking.'}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => refetch?.()} className={`${BUTTON} border border-red-300 bg-white text-red-700 hover:bg-red-100`}>
            Réessayer
          </button>
          {backLink}
        </div>
      </div>
    );
  }

  if (isLoading || !stats) return <DetailSkeleton />;

  const { booking, details, total, alerts } = stats;
  const activeAlerts = ALERTS.filter((alert) => alerts[alert.key]);
  // Prévus non renseignés (booking ancien ou importé) : le nombre de rattachés en tient lieu.
  const plannedKnown = booking.planned_quantity != null;
  // Le serveur refuse la suppression tant qu'un conteneur reste à traiter : on le dit avant.
  const pending = Number(total.solde) || 0;
  const deleteBlocked = pending > 0;

  function openDelete() {
    setDeleteError(null);
    setConfirmDelete(true);
  }

  function confirmDeletion() {
    setDeleteError(null);
    deleteBooking.mutate(booking.id, {
      onSuccess: () => {
        showToast(`Booking « ${booking.booking_number} » supprimé.`);
        navigate(origin.to, { replace: true, state: origin.state });
      },
      onError: (err) => setDeleteError(err.message || 'Suppression impossible.'),
    });
  }

  return (
    <div className="mx-auto max-w-6xl">
      <Breadcrumbs items={[{ label: 'Bookings', to: origin.listHref }, { label: booking.booking_number, className: 'font-mono' }]} />

      <header className="mt-3 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <span
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-800 to-slate-950 text-white shadow-sm"
            aria-hidden="true"
          >
            <DocumentIcon className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="break-all font-mono text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{booking.booking_number}</h1>
              <StatusBadge status={booking.status} />
            </div>
            <dl className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
              <div className="flex items-center gap-1.5">
                <dt className="text-slate-500">Compagnie</dt>
                <dd className="font-medium text-slate-900">{booking.shipping_company}</dd>
              </div>
              <div className="flex items-center gap-1.5">
                <dt className="text-slate-500">Client</dt>
                <dd>
                  {booking.client ? (
                    <OriginLink to={`/clients/${booking.client.id}`} className={`inline-flex min-h-6 items-center rounded font-medium text-slate-900 hover:underline ${FOCUS_RING}`}>
                      {booking.client.name}
                    </OriginLink>
                  ) : (
                    <span className="text-slate-500">Sans client</span>
                  )}
                </dd>
              </div>
              <div className="flex items-center gap-1.5">
                <dt className="text-slate-500">Période</dt>
                <dd className="tabular-nums text-slate-900">
                  <span>{formatDate(booking.start_date)}</span>
                  <span className="mx-1.5 text-slate-400" aria-hidden="true">
                    →
                  </span>
                  <span className="sr-only"> au </span>
                  {booking.end_date ? <span>{formatDate(booking.end_date)}</span> : <span className="text-slate-500">Sans date de fin</span>}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="flex flex-col gap-2 lg:shrink-0 lg:items-end">
          {/* Mobile : « Retour » sur toute la largeur, puis les actions deux par deux. */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
            {backLink}
            {canCreateContainer && (
              <Link
                to={`/containers/new?booking_id=${booking.id}`}
                state={{ returnTo: here }}
                className={`${BUTTON} col-span-2 bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:bg-slate-950`}
              >
                <PlusIcon className="h-4 w-4" />
                Ajouter un conteneur
              </Link>
            )}
            {canOpenFile && (
              <Link
                to={`/facturation/dossiers/nouveau?booking_id=${booking.id}`}
                state={{ returnTo: here }}
                title={tBilling('bookingFile.openHint')}
                className={`${BUTTON} col-span-2 border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}
              >
                <DocumentIcon className="h-4 w-4" />
                {tBilling('bookingFile.open')}
              </Link>
            )}
            {canUpdate && (
              <Link
                to={`/bookings/${booking.id}/edit`}
                state={{ from: location.state?.from, fromState: location.state?.fromState, returnTo: here }}
                className={`${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 ${canDelete ? '' : 'col-span-2'}`}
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
                className={`${BUTTON} border border-red-200 bg-white text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-500 disabled:hover:bg-white ${canUpdate ? '' : 'col-span-2'}`}
              >
                <TrashIcon className="h-4 w-4" />
                Supprimer
              </button>
            )}
          </div>
          {canDelete && deleteBlocked && (
            <p id="delete-blocked" className="flex items-start gap-1.5 text-xs text-slate-600">
              <LockIcon className="mt-px h-3.5 w-3.5" />
              Suppression impossible : {pending} {plural(pending, 'conteneur non traité', 'conteneurs non traités')}.
            </p>
          )}
        </div>
      </header>

      {activeAlerts.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-2">
          {activeAlerts.map((alert) => (
            <p key={alert.key} role="alert" className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${alert.tone}`}>
              <WarningIcon />
              {alert.text(stats)}
            </p>
          ))}
        </div>
      )}

      {/* Les 3 quantités restent côte à côte, même sur petit écran : information principale de la page. */}
      <div className="mt-6 grid grid-cols-3 gap-2 sm:gap-4">
        <StatCard
          code="QTE_BK"
          label="Conteneurs prévus"
          value={total.qte_bk}
          hint={plannedKnown ? `${total.attached} ${plural(total.attached, 'rattaché', 'rattachés')}` : 'Non renseigné : nombre rattaché'}
        />
        <StatCard code="QTE_ENL" label="Enlevés" value={total.qte_enl} hint={`${total.pct}% enlevés`} />
        <StatCard code="SOLDE" label="Restants à enlever" value={total.solde} />
      </div>

      {/* Pleine largeur : les 5 colonnes du détail restent lisibles sans défilement. */}
      <div className="mt-6 space-y-6">
        <section aria-labelledby="details-title" className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm">
          <h2 id="details-title" className="border-b border-slate-100 px-5 py-4 text-base font-semibold text-slate-900">
            Détail par type
          </h2>
          <div className="p-3 sm:p-5">
            <Table columns={DETAIL_COLUMNS} data={details} stack={false} />
          </div>
        </section>
        <BookingContainers bookingId={id} />
        {/* Ouvrir un dossier se fait depuis l'en-tête : la section n'en répète pas le bouton. */}
        {can('billing:read') && (
          <RelatedFiles filter={{ booking_id: validId }} showBooking={false} emptyText={tBilling('related.emptyBooking')} />
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Supprimer ce booking ?"
        message={`Le booking « ${booking.booking_number} » (${booking.shipping_company}) sera retiré des listes ; son numéro restera réservé.`}
        confirmLabel="Supprimer"
        loading={deleteBooking.isPending}
        error={deleteError}
        onConfirm={confirmDeletion}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}

/** Conteneurs du booking, 10 par page, avec leur traitement (marquer / annuler). */
function BookingContainers({ bookingId }) {
  // Fiche d'un conteneur ouverte d'ici : son « Retour » ramène à ce booking, filtres compris.
  const here = useHereAsReturn();
  const { filters, updateParams, handleFilterChange, resetFilters } = useListParams(readContainerFilters);
  const { page } = filters;
  const setPage = (next) => updateParams({ page: next });
  const hasFilters = Boolean(filters.type || filters.state || filters.status);
  const { data, isLoading, isFetching } = useContainers({
    booking_id: bookingId,
    ...containerQuery(filters),
    page,
    limit: CONTAINERS_PAGE_SIZE,
  });
  const { t } = useTranslation('exits');
  const cancelProcessing = useCancelContainerProcessing();
  const [cancelTarget, setCancelTarget] = useState(null);
  // Sortie du conteneur : destination, motif, véhicule et chauffeur dans une fenêtre (bon de sortie à la clé).
  const [processTarget, setProcessTarget] = useState(null);
  const { can } = useAuth();
  const canProcess = can('containers:process');
  const canUnprocess = can('containers:unprocess');

  const containers = data?.containers ?? [];
  const total = data?.pagination?.total ?? containers.length;

  const changeFilter = handleFilterChange;
  const clearFilters = resetFilters;

  function openCancelDialog(row) {
    cancelProcessing.reset();
    setCancelTarget(row);
  }

  function confirmCancel(reason) {
    cancelProcessing.mutate(
      { id: cancelTarget.id, reason, bookingId, type: cancelTarget.type },
      { onSuccess: () => setCancelTarget(null) }
    );
  }

  const columns = [
    {
      key: 'container_number',
      label: 'N° conteneur',
      render: (row) => (
        // La fiche du conteneur ramène ici (« Retour à la liste »), filtres compris.
        <Link
          to={`/containers/${row.id}`}
          state={{ from: here.to, fromState: here.state }}
          className={`inline-flex min-h-11 items-center rounded font-mono font-medium text-slate-900 hover:underline md:min-h-6 ${FOCUS_RING}`}
        >
          {row.container_number}
        </Link>
      ),
    },
    { key: 'type', label: 'Type', render: (row) => <ContainerTypeTag type={row.type} /> },
    { key: 'state', label: 'État', render: (row) => <ContainerStateLabel state={row.state} /> },
    { key: 'is_processed', label: 'Statut', render: (row) => <ProcessingBadge container={row} /> },
  ];

  // Colonne d'actions seulement pour qui peut agir ; le lecteur consulte un tableau sans boutons.
  if (canProcess || canUnprocess) {
    columns.push({
      key: 'actions',
      label: 'Actions',
      render: (row) => {
        if (row.is_processed) {
          if (!canUnprocess) return null;
          return (
            <button
              type="button"
              onClick={() => openCancelDialog(row)}
              aria-label={`Annuler le traitement de ${row.container_number}`}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-amber-800 transition-colors duration-150 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
            >
              <UndoIcon className="h-4 w-4" />
              Annuler
            </button>
          );
        }
        // Seul un conteneur sur le parc part en sortie ; « en cours » a sa propre action (sortie suivante).
        if (!canProcess || processingStatus(row) !== 'en_attente') return null;
        return (
          <button
            type="button"
            onClick={() => setProcessTarget(row)}
            aria-label={`${t('actions.exit')} ${row.container_number}`}
            className={`min-h-11 cursor-pointer rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-100 ${FOCUS_RING}`}
          >
            {t('actions.exitShort')}
          </button>
        );
      },
    });
  }

  return (
    <section aria-labelledby="containers-title" className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 id="containers-title" className="text-base font-semibold text-slate-900">
            Conteneurs
          </h2>
          <p className="min-h-5 text-sm tabular-nums text-slate-500" aria-live="polite">
            {isLoading ? '' : `${total} conteneur${total > 1 ? 's' : ''}`}
          </p>
        </div>
        {/* Téléphone : Type et État côte à côte, Statut (libellés plus longs) en dessous. */}
        <div role="group" aria-label="Filtrer les conteneurs" className="grid grid-cols-2 gap-2 sm:flex sm:items-end">
          {CONTAINER_FILTERS.map((filter, index) => (
            <div key={filter.key} className={`flex min-w-0 flex-col gap-1 ${index === CONTAINER_FILTERS.length - 1 ? 'col-span-2' : ''}`}>
              <label htmlFor={`containers-${filter.key}`} className="text-xs font-medium text-slate-600">
                {filter.label}
              </label>
              <select
                id={`containers-${filter.key}`}
                value={filters[filter.key]}
                onChange={(event) => changeFilter(filter.key, event.target.value)}
                className={`min-h-11 w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-2 py-2 text-base text-slate-800 sm:min-h-9 sm:w-36 sm:text-sm ${FOCUS_RING}`}
              >
                <option value="">Tous</option>
                {filter.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>
      <div className="p-3 sm:p-5">
        {isLoading ? (
          <Loader inline label="Chargement des conteneurs…" />
        ) : (
          <div aria-busy={isFetching} className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : ''}`}>
            {hasFilters && containers.length === 0 ? (
              <div className="flex flex-col items-center px-4 py-10 text-center">
                <p className="text-sm text-slate-600">Aucun conteneur ne correspond à ces filtres.</p>
                <button
                  type="button"
                  onClick={clearFilters}
                  className={`mt-3 min-h-11 cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 ${FOCUS_RING}`}
                >
                  Effacer les filtres
                </button>
              </div>
            ) : containers.length === 0 ? (
              <p className="px-2 py-8 text-center text-sm text-slate-500">Aucun conteneur pour ce booking.</p>
            ) : (
              <>
                {/* Tablette et ordinateur : tableau ; téléphone : une carte par conteneur (modèle Chauffeurs). */}
                <div className="hidden md:block">
                  <Table columns={columns} data={containers} emptyMessage="Aucun conteneur pour ce booking." />
                </div>
                <ul aria-label="Conteneurs du booking" className="space-y-3 md:hidden">
                  {containers.map((row) => (
                    <li key={row.id}>
                      <BookingContainerCard
                        container={row}
                        linkState={{ from: here.to, fromState: here.state }}
                        canProcess={canProcess}
                        canUnprocess={canUnprocess}
                        onProcess={() => setProcessTarget(row)}
                        onUnprocess={() => openCancelDialog(row)}
                      />
                    </li>
                  ))}
                </ul>
              </>
            )}
            {total > CONTAINERS_PAGE_SIZE && <Pagination page={page} limit={CONTAINERS_PAGE_SIZE} total={total} onPageChange={setPage} />}
          </div>
        )}
      </div>

      <ReasonDialog
        open={Boolean(cancelTarget)}
        title="Annuler le traitement ?"
        description={
          cancelTarget
            ? `Le conteneur ${cancelTarget.container_number} redeviendra « à traiter ». Son mouvement d’entrée sera marqué annulé et restera dans l’historique ; la mission du véhicule, s’il y en a une, est annulée.`
            : ''
        }
        label="Motif de l’annulation"
        confirmLabel="Annuler le traitement"
        loading={cancelProcessing.isPending}
        error={cancelProcessing.error?.message ?? null}
        onConfirm={confirmCancel}
        onCancel={() => setCancelTarget(null)}
      />

      <ExitContainerDialog open={Boolean(processTarget)} container={processTarget} bookingId={bookingId} canShare={canProcess} canAssign={can('vehicles:assign')} onClose={() => setProcessTarget(null)} />
    </section>
  );
}

// Squelette à la forme de la page : rien ne saute à l'arrivée des données.
function DetailSkeleton() {
  const bar = 'rounded bg-slate-200 motion-safe:animate-pulse';
  return (
    <div role="status" aria-busy="true" aria-label="Chargement du booking" className="mx-auto max-w-6xl">
      <span className="sr-only">Chargement du booking…</span>
      <div aria-hidden="true">
        <div className={`h-4 w-40 ${bar}`} />
        <div className="mt-4 flex items-center gap-4">
          <div className="h-14 w-14 rounded-2xl bg-slate-200 motion-safe:animate-pulse" />
          <div className="space-y-2">
            <div className={`h-7 w-56 ${bar}`} />
            <div className={`h-5 w-72 ${bar}`} />
          </div>
        </div>
        <div className="mt-6 grid grid-cols-3 gap-2 sm:gap-4">
          {[0, 1, 2].map((index) => (
            <div key={index} className="h-24 rounded-lg border border-slate-200 bg-white" />
          ))}
        </div>
        <div className="mt-6 space-y-6">
          <div className="h-48 rounded-xl border border-slate-200 bg-white" />
          <div className="h-64 rounded-xl border border-slate-200 bg-white" />
        </div>
      </div>
    </div>
  );
}

/**
 * Conteneur d'un booking sur téléphone : numéro (lien vers sa fiche), traitement, type, état et
 * catégorie, arrivée, puis les actions sur deux colonnes (cibles 44 px), comme les cartes Chauffeurs.
 */
function BookingContainerCard({ container, linkState, canProcess, canUnprocess, onProcess, onUnprocess }) {
  const { t } = useTranslation('exits');
  const number = container.container_number;
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-slate-100 to-slate-200 text-slate-600 ring-1 ring-inset ring-slate-300/60"
          aria-hidden="true"
        >
          <ContainerIcon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <Link
              to={`/containers/${container.id}`}
              state={linkState}
              className={`inline-flex min-h-11 items-center break-all rounded font-mono font-semibold text-slate-900 hover:underline ${FOCUS_RING}`}
            >
              {number}
            </Link>
            <ProcessingBadge container={container} />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <ContainerTypeTag type={container.type} />
            <ContainerStateLabel state={container.state} />
            {container.category && <ContainerCategoryBadge category={container.category} />}
          </div>
        </div>
      </div>
      <dl className="mt-3 space-y-2 text-sm">
        <CardRow icon={<ClockIcon className="h-4 w-4" />} label="Arrivée">
          {container.arrival_datetime ? (
            <span className="tabular-nums text-slate-700">Arrivé le {formatDateTime(container.arrival_datetime)}</span>
          ) : (
            <span className="text-slate-500">Arrivée non renseignée</span>
          )}
        </CardRow>
      </dl>
      <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 [&>*:last-child:nth-child(odd)]:col-span-2">
        <CardAction to={`/containers/${container.id}`} state={linkState} tone="view" label={`Voir ${number}`} text="Voir" icon={<EyeIcon className="h-4 w-4" />} />
        {processingStatus(container) === 'en_attente' && canProcess && (
          <CardAction onClick={onProcess} tone="assign" label={`${t('actions.exit')} ${number}`} text={t('actions.exitShort')} icon={<ArrowOutIcon className="h-4 w-4" />} />
        )}
        {container.is_processed && canUnprocess && (
          <CardAction onClick={onUnprocess} tone="warning" label={`Annuler le traitement de ${number}`} text="Annuler" icon={<UndoIcon className="h-4 w-4" />} />
        )}
      </div>
    </article>
  );
}
