import { useCallback, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useBookings, useDeleteBooking, useShippingCompanies } from '../hooks/useBookings';
import { useClientSearch } from '../hooks/useClientSearch';
import { useListParams, usePageClamp } from '../hooks/useListParams';
import { useHereAsReturn } from '../hooks/useReturnTo';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Table from '../components/Table';
import Pagination from '../components/Pagination';
import FilterBar from '../components/FilterBar';
import StatusBadge from '../components/StatusBadge';
import ConfirmDialog from '../components/ConfirmDialog';
import IconAction from '../components/IconAction';
import EmptyState from '../components/EmptyState';
import { EyeIcon, PencilIcon, PlusIcon, TrashIcon } from '../components/icons';
import { formatDate } from '../utils/date';
import { PAGE_SIZES, readId, readPagination, readText } from '../utils/listParams';

const STATUS_OPTIONS = [
  { value: 'en_cours', label: 'En cours' },
  { value: 'retard', label: 'En retard' },
  { value: 'cloture', label: 'Clôturé' },
];
const STATUS_VALUES = STATUS_OPTIONS.map((option) => option.value);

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
  const { data: companies = [] } = useShippingCompanies();
  const clientSearch = useClientSearch(filters.client_id ?? '');

  const bookings = data?.bookings ?? [];
  const pagination = data?.pagination ?? { page: filters.page, limit: filters.limit, total: 0 };
  usePageClamp({ data, isFetching, total: pagination.total, limit: pagination.limit, page: filters.page, updateParams });

  const filterFields = [
    { key: 'status', label: 'Statut', type: 'select', options: STATUS_OPTIONS, placeholder: 'Tous les statuts' },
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
    { key: 'search', label: 'Recherche', type: 'text', placeholder: 'N°, compagnie, client…' },
  ];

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
      render: (booking) => <BookingNumberLink booking={booking} state={linkState} />,
    },
    { key: 'shipping_company', label: 'Compagnie', wrap: true },
    { key: 'client', label: 'Client', wrap: true, render: (booking) => <ClientCell booking={booking} /> },
    { key: 'period', label: 'Période', render: (booking) => <Period booking={booking} /> },
    { key: 'status', label: 'Statut', render: (booking) => <StatusBadge status={booking.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (booking) => (
        <div className="-ml-2 flex items-center gap-1">
          <IconAction to={`/bookings/${booking.id}`} state={linkState} label={`Voir ${booking.booking_number}`} title="Voir">
            <EyeIcon className="h-4 w-4" />
          </IconAction>
          {canUpdate && (
            <IconAction to={`/bookings/${booking.id}/edit`} state={formState} label={`Modifier ${booking.booking_number}`} title="Modifier">
              <PencilIcon className="h-4 w-4" />
            </IconAction>
          )}
          {canDelete && (
            <IconAction onClick={() => openDeleteDialog(booking)} label={`Supprimer ${booking.booking_number}`} title="Supprimer" danger>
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
        {canCreate && (
          <button
            type="button"
            onClick={() => navigate('/bookings/new', { state: { returnTo: here } })}
            className={`inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 active:bg-slate-950 sm:w-auto ${FOCUS_RING}`}
          >
            <PlusIcon className="h-4 w-4" />
            Nouveau booking
          </button>
        )}
      </header>

      <div className="mt-6">
        <FilterBar fields={filterFields} filters={filters} onFilterChange={handleFilterChange} onReset={resetFilters} />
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
      <Link
        to={`/clients/${booking.client_id}`}
        className={`block break-words rounded font-medium text-slate-900 hover:underline ${FOCUS_RING}`}
      >
        {booking.client_name ?? `Client #${booking.client_id}`}
      </Link>
      {booking.client_code && <p className="font-mono text-xs tabular-nums text-slate-500">{booking.client_code}</p>}
    </div>
  );
}

function Period({ booking }) {
  return (
    <span className="whitespace-nowrap tabular-nums text-slate-700">
      {formatDate(booking.start_date)}
      <span className="mx-1.5 text-slate-400" aria-hidden="true">
        →
      </span>
      <span className="sr-only"> au </span>
      {booking.end_date ? formatDate(booking.end_date) : <span className="text-slate-500">Sans date de fin</span>}
    </span>
  );
}

function BookingCard({ booking, linkState, formState, canUpdate, canDelete, onDelete }) {
  const cardAction = 'inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border text-sm font-medium transition';
  return (
    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <BookingNumberLink booking={booking} state={linkState} className="inline-flex min-h-11 items-center sm:min-h-0" />
        <StatusBadge status={booking.status} />
      </div>
      <dl className="mt-3 flex-1 space-y-2 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-slate-500">Compagnie</dt>
          <dd className="text-right font-medium text-slate-800">{booking.shipping_company}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-slate-500">Client</dt>
          <dd className="min-w-0 text-right">
            <ClientCell booking={booking} />
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-slate-500">Période</dt>
          <dd className="text-right">
            <Period booking={booking} />
          </dd>
        </div>
      </dl>
      <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3">
        <Link
          to={`/bookings/${booking.id}`}
          state={linkState}
          aria-label={`Voir ${booking.booking_number}`}
          className={`${cardAction} border-slate-200 text-slate-700 hover:bg-slate-50 ${FOCUS_RING}`}
        >
          <EyeIcon className="h-4 w-4" />
          Voir
        </Link>
        {canUpdate && (
          <Link
            to={`/bookings/${booking.id}/edit`}
            state={formState}
            aria-label={`Modifier ${booking.booking_number}`}
            className={`${cardAction} border-slate-200 text-slate-700 hover:bg-slate-50 ${FOCUS_RING}`}
          >
            <PencilIcon className="h-4 w-4" />
            Modifier
          </Link>
        )}
        {canDelete && (
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Supprimer ${booking.booking_number}`}
            className={`${cardAction} border-red-200 text-red-600 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400`}
          >
            <TrashIcon className="h-4 w-4" />
            Supprimer
          </button>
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
