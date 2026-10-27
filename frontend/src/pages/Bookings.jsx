import { useCallback, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useBookingListStats, useBookings, useDeleteBooking, useShippingCompanies } from '../hooks/useBookings';
import { useClientSearch } from '../hooks/useClientSearch';
import { useListParams, usePageClamp } from '../hooks/useListParams';
import { useHereAsReturn } from '../hooks/useReturnTo';
import OriginLink from '../components/OriginLink';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Table from '../components/Table';
import Pagination from '../components/Pagination';
import FilterBar from '../components/FilterBar';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import BookingDelay from '../components/BookingDelay';
import ConfirmDialog from '../components/ConfirmDialog';
import IconAction from '../components/IconAction';
import CardAction from '../components/CardAction';
import EmptyState from '../components/EmptyState';
import CardRow from '../components/CardRow';
import {
  AlertIcon,
  BuildingIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  ContainerIcon,
  DocumentIcon,
  EyeIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
  TruckIcon,
  UserIcon,
} from '../components/icons';
import { DraftsButton } from '../components/DraftsNotice';
import ExportMenu from '../components/ExportMenu';
import { formatDate } from '../utils/date';
import { PAGE_SIZES, readId, readPagination, readText } from '../utils/listParams';

// Statuts calculés par l'API, filtrés par les cartes d'indicateurs.
const STATUS_VALUES = ['en_attente', 'en_cours', 'retard', 'cloture'];

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

/**
 * Filtres lus dans l'URL, nettoyés : une URL modifiée à la main ne doit pas
 * provoquer un 400 de l'API (statut inconnu, client non numérique…).
 */
function readFilters(searchParams) {
  const filters = {};
  const status = searchParams.get('status');
  if (STATUS_VALUES.includes(status)) filters.status = status;
  const company = readText(searchParams.get('shipping_company'));
  if (company) filters.shipping_company = company;
  const clientId = readId(searchParams.get('client_id'));
  if (clientId) filters.client_id = clientId;
  const search = readText(searchParams.get('search'));
  if (search) filters.search = search;
  return { ...filters, ...readPagination(searchParams) };
}

function countLabel(total) {
  return `${total} booking${total > 1 ? 's' : ''}`;
}

const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;
const share = (count, total) => (total > 0 ? `${Math.round((count / total) * 100)} % des bookings` : undefined);

export default function Bookings() {
  const navigate = useNavigate();
  const location = useLocation();
  // La fiche booking ramène à cette liste, filtres et page compris.
  const linkState = { from: `${location.pathname}${location.search}` };
  // Formulaires ouverts d'ici : « Annuler » y ramène, filtres compris.
  const here = useHereAsReturn();
  const formState = { ...linkState, returnTo: here };
  // Actions affichées selon les droits ; le serveur refuse de toute façon (403).
  const { can } = useAuth();
  const canCreate = can('bookings:create');
  const canUpdate = can('bookings:update');
  const canDelete = can('bookings:delete');
  const { showToast } = useToast();
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState(null);

  const { filters, updateParams, handleFilterChange, resetFilters } = useListParams(readFilters);
  const hasFilters = Boolean(filters.status || filters.shipping_company || filters.client_id || filters.search);

  const { data, isLoading, isFetching, isError, error, refetch } = useBookings(filters);
  const deleteBooking = useDeleteBooking();
  const stats = useBookingListStats();
  const { data: companies = [] } = useShippingCompanies();
  const clientSearch = useClientSearch(filters.client_id ?? '');

  const bookings = data?.bookings ?? [];
  const pagination = data?.pagination ?? { page: filters.page, limit: filters.limit, total: 0 };
  usePageClamp({ data, isFetching, total: pagination.total, limit: pagination.limit, page: filters.page, updateParams });

  // Le statut se choisit par les cartes (pas de liste déroulante en double).
  const filterFields = [
    { key: 'search', label: 'Recherche', type: 'text', placeholder: 'N°, compagnie, client…', primary: true, grow: true },
    {
      key: 'shipping_company',
      label: 'Compagnie maritime',
      type: 'combobox',
      options: companies.map((company) => ({ value: company, label: company })),
      selectedLabel: filters.shipping_company ?? null,
      placeholder: 'Toutes les compagnies',
    },
    {
      key: 'client_id',
      label: 'Client',
      type: 'combobox',
      options: clientSearch.options,
      onSearch: clientSearch.onSearch,
      loading: clientSearch.loading,
      // Le libellé arrive avec la fiche du client ; en attendant, son numéro.
      selectedLabel: clientSearch.selectedLabel ?? (filters.client_id ? `Client #${filters.client_id}` : null),
      placeholder: 'Tous les clients',
    },
  ];

  // Indicateurs : tous les bookings actifs (pas la page filtrée) ; un clic filtre la liste par statut.
  const kpi = stats.data;
  const kpiLoading = stats.isLoading;
  const kpiValue = (value) => (stats.isError ? '—' : (value ?? 0));
  const toggleStatus = (status) => handleFilterChange('status', filters.status === status ? '' : status);

  function openDeleteDialog(booking) {
    setDeleteError(null);
    setDeleteTarget(booking);
  }

  const closeDeleteDialog = useCallback(() => {
    setDeleteTarget(null);
    setDeleteError(null);
  }, []);

  function handleDeleteConfirm() {
    if (!deleteTarget) return;
    const { id, booking_number: number } = deleteTarget;
    setDeleteError(null);
    deleteBooking.mutate(id, {
      onSuccess: () => {
        setDeleteTarget(null);
        showToast(`Booking « ${number} » supprimé.`);
      },
      onError: (err) => setDeleteError(err.message || 'Suppression impossible.'),
    });
  }

  const columns = [
    {
      key: 'booking_number',
      label: 'N° Booking',
      render: (booking) => <BookingNumberLink booking={booking} state={linkState} className="inline-flex min-h-6 items-center" />,
    },
    { key: 'shipping_company', label: 'Compagnie', wrap: true },
    { key: 'client', label: 'Client', wrap: true, render: (booking) => <ClientCell booking={booking} /> },
    { key: 'period', label: 'Période', render: (booking) => <Period booking={booking} /> },
    {
      key: 'status',
      label: 'Statut',
      render: (booking) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={booking.status} />
          <BookingDelay status={booking.status} daysPastEnd={booking.days_past_end} />
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (booking) => (
        <div className="-ml-2 flex items-center gap-1">
          <IconAction to={`/bookings/${booking.id}`} state={linkState} tone="view" label={`Voir ${booking.booking_number}`} title="Voir">
            <EyeIcon className="h-4 w-4" />
          </IconAction>
          {canUpdate && (
            <IconAction to={`/bookings/${booking.id}/edit`} state={formState} tone="edit" label={`Modifier ${booking.booking_number}`} title="Modifier">
              <PencilIcon className="h-4 w-4" />
            </IconAction>
          )}
          {canDelete && (
            <IconAction onClick={() => openDeleteDialog(booking)} label={`Supprimer ${booking.booking_number}`} title="Supprimer" tone="danger">
              <TrashIcon className="h-4 w-4" />
            </IconAction>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Bookings</h1>
          <p className="mt-1 text-sm text-slate-500" aria-live="polite">
            {isLoading ? (
              <span className="inline-block h-4 w-24 rounded bg-slate-200 align-middle motion-safe:animate-pulse" aria-hidden="true" />
            ) : (
              <>
                <span className="font-medium tabular-nums text-slate-700">{countLabel(pagination.total)}</span>
                <span className="hidden sm:inline"> · réservations portuaires</span>
              </>
            )}
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {/* Export : pour tout compte qui lit le module ; le serveur revérifie le droit. */}
          <ExportMenu module="bookings" filters={filters} empty={data?.pagination?.total === 0} />
          {canCreate && (
            <>
              <DraftsButton resource="bookings" />
              <button
                type="button"
                onClick={() => navigate('/bookings/new', { state: { returnTo: here } })}
                className={`inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 active:bg-slate-950 sm:w-auto ${FOCUS_RING}`}
              >
                <PlusIcon className="h-4 w-4" />
                Nouveau booking
              </button>
            </>
          )}
        </div>
      </header>

      <section aria-label="Indicateurs des bookings" className="mt-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <StatCard
            variant="kpi"
            label="Total bookings"
            value={kpiValue(kpi?.total)}
            hint={kpi ? `${plural(kpi.remaining_containers, 'conteneur')} à traiter` : undefined}
            icon={<DocumentIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="slate"
            loading={kpiLoading}
            active={!filters.status}
            onClick={() => handleFilterChange('status', '')}
          />
          <StatCard
            variant="kpi"
            label="En attente"
            value={kpiValue(kpi?.by_status.en_attente)}
            hint={kpi ? share(kpi.by_status.en_attente, kpi.total) : undefined}
            icon={<ClockIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="amber"
            loading={kpiLoading}
            active={filters.status === 'en_attente'}
            onClick={() => toggleStatus('en_attente')}
          />
          <StatCard
            variant="kpi"
            label="En cours"
            value={kpiValue(kpi?.by_status.en_cours)}
            hint={kpi ? share(kpi.by_status.en_cours, kpi.total) : undefined}
            icon={<TruckIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="blue"
            loading={kpiLoading}
            active={filters.status === 'en_cours'}
            onClick={() => toggleStatus('en_cours')}
          />
          <StatCard
            variant="kpi"
            label="En retard"
            value={kpiValue(kpi?.by_status.retard)}
            hint={kpi ? (kpi.late_containers > 0 ? `${plural(kpi.late_containers, 'conteneur')} en attente` : 'Aucun retard') : undefined}
            icon={<AlertIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="red"
            loading={kpiLoading}
            active={filters.status === 'retard'}
            onClick={() => toggleStatus('retard')}
          />
          <StatCard
            variant="kpi"
            label="Clôturés"
            value={kpiValue(kpi?.by_status.cloture)}
            hint={kpi ? share(kpi.by_status.cloture, kpi.total) : undefined}
            icon={<CheckCircleIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="emerald"
            loading={kpiLoading}
            active={filters.status === 'cloture'}
            onClick={() => toggleStatus('cloture')}
          />
        </div>
        {stats.isError && (
          <p role="alert" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-red-700">
            Indicateurs indisponibles pour le moment.
            <button
              type="button"
              onClick={() => stats.refetch()}
              className={`min-h-11 cursor-pointer rounded font-medium underline underline-offset-2 hover:text-red-800 sm:min-h-6 ${FOCUS_RING}`}
            >
              Réessayer
            </button>
          </p>
        )}
      </section>

      <div className="mt-4">
        <FilterBar collapsible fields={filterFields} filters={filters} onFilterChange={handleFilterChange} onReset={resetFilters} />
      </div>

      <section aria-label="Liste des bookings" className="mt-4">
        {isError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
            <p className="text-sm text-red-700">{error?.message || 'Impossible de charger les bookings.'}</p>
            <button
              type="button"
              onClick={() => refetch()}
              className="mt-3 min-h-11 cursor-pointer rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
            >
              Réessayer
            </button>
          </div>
        ) : isLoading ? (
          <ListSkeleton />
        ) : bookings.length === 0 ? (
          <EmptyState
            title="Aucun booking trouvé"
            hasFilters={hasFilters}
            filteredMessage="Aucun booking ne correspond à ces filtres. Essayez un autre statut, une autre compagnie ou un autre client."
            emptyMessage="Enregistrez votre première réservation portuaire : son statut sera calculé à partir de ses conteneurs."
            readOnlyMessage="Aucun booking n'est encore enregistré."
            createLabel="Créer un booking"
            onReset={resetFilters}
            onCreate={canCreate ? () => navigate('/bookings/new', { state: { returnTo: here } }) : undefined}
          />
        ) : (
          <div data-testid="bookings-results" aria-busy={isFetching} className="relative">
            {/* Changement de page ou de filtre : l'ancienne liste reste lisible, atténuée. */}
            {isFetching && (
              <div className="absolute inset-x-0 -top-2 h-0.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                <div className="h-full w-1/3 rounded-full bg-slate-600 motion-safe:animate-pulse" />
              </div>
            )}
            <div className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : 'opacity-100'}`}>
              {/* Grand écran (≥ 1280 px) : tableau */}
              <div className="hidden overflow-hidden rounded-xl shadow-sm xl:block">
                <Table columns={columns} data={bookings} emptyMessage="Aucun booking trouvé." />
              </div>

              {/* Mobile, tablette et petit portable : cartes */}
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:hidden">
                {bookings.map((booking) => (
                  <li key={booking.id}>
                    <BookingCard
                      booking={booking}
                      linkState={linkState}
                      formState={formState}
                      canUpdate={canUpdate}
                      canDelete={canDelete}
                      onDelete={() => openDeleteDialog(booking)}
                    />
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-2">
              <Pagination
                page={pagination.page}
                limit={pagination.limit}
                total={pagination.total}
                limitOptions={PAGE_SIZES}
                onPageChange={(page) => updateParams({ page })}
                onLimitChange={(limit) => updateParams({ limit, page: 1 })}
              />
            </div>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Supprimer ce booking ?"
        message={
          deleteTarget
            ? `Le booking « ${deleteTarget.booking_number} » (${deleteTarget.shipping_company}) sera retiré des listes ; son numéro restera réservé. Un booking dont des conteneurs ne sont pas traités ne peut pas être supprimé.`
            : ''
        }
        confirmLabel="Supprimer"
        loading={deleteBooking.isPending}
        error={deleteError}
        onConfirm={handleDeleteConfirm}
        onCancel={closeDeleteDialog}
      />
    </div>
  );
}

function BookingNumberLink({ booking, state, className = '' }) {
  return (
    <Link
      to={`/bookings/${booking.id}`}
      state={state}
      className={`rounded font-mono text-sm font-semibold tabular-nums text-slate-900 hover:underline ${FOCUS_RING} ${className}`}
    >
      {booking.booking_number}
    </Link>
  );
}

function ClientCell({ booking }) {
  if (!booking.client_id) return <span className="text-slate-500">—</span>;
  return (
    <div className="min-w-0">
      <OriginLink
        to={`/clients/${booking.client_id}`}
        className={`flex min-h-6 items-center break-words rounded font-medium text-slate-900 hover:underline ${FOCUS_RING}`}
      >
        {booking.client_name ?? `Client #${booking.client_id}`}
      </OriginLink>
      {booking.client_code && <p className="font-mono text-xs tabular-nums text-slate-500">{booking.client_code}</p>}
    </div>
  );
}

function Period({ booking }) {
  return (
    // Deux blocs insécables : sur une carte étroite, la date de fin passe à la ligne entière.
    <span className="tabular-nums text-slate-700">
      <span className="whitespace-nowrap">
        {formatDate(booking.start_date)}
        <span className="mx-1.5 text-slate-400" aria-hidden="true">
          →
        </span>
      </span>
      <span className="sr-only"> au</span>{' '}
      <span className="whitespace-nowrap">{booking.end_date ? formatDate(booking.end_date) : <span className="text-slate-500">Sans date de fin</span>}</span>
    </span>
  );
}

/** « 4 rattachés sur 6 prévus » (sans quantité prévue : les rattachés seulement). */
function containersLabel(booking) {
  const attached = Number(booking.attached_count ?? 0);
  const planned = booking.planned_quantity == null ? null : Number(booking.planned_quantity);
  const rattaches = `${attached} rattaché${attached > 1 ? 's' : ''}`;
  return planned == null ? rattaches : `${rattaches} sur ${planned} prévu${planned > 1 ? 's' : ''}`;
}

/**
 * Booking sur téléphone et tablette, sur le modèle des cartes Chauffeurs : identité (numéro,
 * statut, retard), informations précédées d'une icône, actions sur deux colonnes (cibles 44 px).
 */
function BookingCard({ booking, linkState, formState, canUpdate, canDelete, onDelete }) {
  const number = booking.booking_number;
  return (
    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md">
      <div className="flex items-start gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-slate-100 to-slate-200 text-slate-600 ring-1 ring-inset ring-slate-300/60"
          aria-hidden="true"
        >
          <DocumentIcon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <BookingNumberLink booking={booking} state={linkState} className="inline-flex min-h-11 items-center break-all sm:min-h-6" />
            <StatusBadge status={booking.status} />
          </div>
          {/* Retard en jours, sous le numéro (rien pour un booking à l'heure ou clôturé). */}
          <div className="mt-1.5 flex flex-wrap items-center gap-2 empty:hidden">
            <BookingDelay status={booking.status} daysPastEnd={booking.days_past_end} />
          </div>
        </div>
      </div>

      <dl className="mt-4 flex-1 space-y-2 text-sm">
        <CardRow icon={<BuildingIcon className="h-4 w-4" />} label="Compagnie maritime">
          <span className="break-words font-medium text-slate-800">{booking.shipping_company}</span>
        </CardRow>
        <CardRow icon={<UserIcon className="h-4 w-4" />} label="Client">
          {booking.client_id ? (
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <OriginLink
                to={`/clients/${booking.client_id}`}
                className={`-my-2.5 inline-flex min-h-11 items-center break-words rounded text-slate-800 hover:text-slate-900 hover:underline sm:my-0 sm:min-h-6 ${FOCUS_RING}`}
              >
                {booking.client_name ?? `Client #${booking.client_id}`}
              </OriginLink>
              {booking.client_code && <span className="font-mono text-xs tabular-nums text-slate-500">{booking.client_code}</span>}
            </span>
          ) : (
            <span className="text-slate-500">Sans client</span>
          )}
        </CardRow>
        <CardRow icon={<CalendarIcon className="h-4 w-4" />} label="Période">
          <Period booking={booking} />
        </CardRow>
        <CardRow icon={<ContainerIcon className="h-4 w-4" />} label="Conteneurs">
          <span className="tabular-nums text-slate-700">{containersLabel(booking)}</span>
        </CardRow>
      </dl>

      {/* Très petit écran : icônes sur une ligne ; sinon deux colonnes (dernière pleine largeur si impair). */}
      <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3 min-[375px]:grid min-[375px]:grid-cols-2 min-[375px]:[&>*:last-child:nth-child(odd)]:col-span-2">
        <CardAction to={`/bookings/${booking.id}`} state={linkState} tone="view" label={`Voir ${number}`} text="Voir" icon={<EyeIcon className="h-4 w-4" />} />
        {canUpdate && (
          <CardAction
            to={`/bookings/${booking.id}/edit`}
            state={formState}
            tone="edit"
            label={`Modifier ${number}`}
            text="Modifier"
            icon={<PencilIcon className="h-4 w-4" />}
          />
        )}
        {canDelete && (
          <CardAction onClick={onDelete} tone="danger" label={`Supprimer ${number}`} text="Supprimer" icon={<TrashIcon className="h-4 w-4" />} />
        )}
      </div>
    </article>
  );
}

// Squelette à la forme exacte du contenu : rien ne saute quand les données arrivent.
function ListSkeleton() {
  const rows = Array.from({ length: 6 }, (_, index) => index);
  const bar = 'rounded bg-slate-200 motion-safe:animate-pulse';
  return (
    <div role="status" aria-busy="true" aria-label="Chargement des bookings">
      <span className="sr-only">Chargement des bookings…</span>
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm xl:block" aria-hidden="true">
        <div className="h-11 border-b border-slate-200 bg-slate-50" />
        {rows.map((row) => (
          <div key={row} className="flex items-center gap-6 border-b border-slate-100 px-4 py-4 last:border-0">
            <div className={`h-4 w-24 ${bar}`} />
            <div className={`h-4 w-24 ${bar}`} />
            <div className={`h-4 flex-1 ${bar}`} />
            <div className={`h-4 w-44 ${bar}`} />
            <div className="h-6 w-20 rounded-full bg-slate-100 motion-safe:animate-pulse" />
            <div className="h-8 w-24 rounded bg-slate-100 motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:hidden" aria-hidden="true">
        {rows.map((row) => (
          <div key={row} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div className={`h-5 w-28 ${bar}`} />
              <div className="h-6 w-20 rounded-full bg-slate-100 motion-safe:animate-pulse" />
            </div>
            <div className="mt-4 space-y-2">
              <div className="h-4 w-full rounded bg-slate-100 motion-safe:animate-pulse" />
              <div className="h-4 w-3/4 rounded bg-slate-100 motion-safe:animate-pulse" />
              <div className="h-4 w-2/3 rounded bg-slate-100 motion-safe:animate-pulse" />
            </div>
            <div className="mt-4 h-11 rounded-lg bg-slate-100 motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}
