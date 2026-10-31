import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useClient, useDeleteClient } from '../hooks/useClients';
import { useBookings } from '../hooks/useBookings';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Table from '../components/Table';
import StatusBadge from '../components/StatusBadge';
import Loader from '../components/Loader';
import Pagination from '../components/Pagination';
import ConfirmDialog from '../components/ConfirmDialog';
import ClientNotFound from '../components/ClientNotFound';
import { ArrowLeftIcon, ExternalLinkIcon, IdCardIcon, LockIcon, MailIcon, PlusIcon, MapPinIcon, PencilIcon, PhoneIcon, SearchIcon, TrashIcon } from '../components/icons';
import Breadcrumbs from '../components/Breadcrumbs';
import { CLIENT_TYPE_COLORS, CLIENT_TYPE_LABELS } from '../utils/clientTypes';
import { formatPhone, phoneHref } from '../utils/phone';
import { formatDate } from '../utils/date';
import { initials } from '../utils/initials';
import { parseClientId } from '../utils/clientId';
import { useHereAsReturn, useOrigin } from '../hooks/useReturnTo';
import OriginLink from '../components/OriginLink';
import RelatedFiles from '../components/billing/RelatedFiles';
import { useListParams } from '../hooks/useListParams';

const BOOKINGS_PAGE_SIZE = 10;

// Filtre par statut des bookings du client ; `empty` complète « Aucun booking … pour ce client. ».
const STATUS_FILTERS = [
  { value: '', label: 'Tous', empty: '' },
  { value: 'en_attente', label: 'En attente', empty: ' en attente' },
  { value: 'en_cours', label: 'En cours', empty: ' en cours' },
  { value: 'retard', label: 'En retard', empty: ' en retard' },
  { value: 'cloture', label: 'Clôturés', empty: ' clôturé' },
];

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${FOCUS_RING}`;

const longDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'Africa/Douala' });

const plural = (count, singular, pluralForm) => (count > 1 ? pluralForm : singular);

/**
 * Raison du blocage de la suppression. Les bookings supprimés restent liés au
 * client (historique) : la liste ne les montre pas, le message les explique.
 */
function deleteBlockedReason(total, deleted) {
  if (deleted === 0) {
    return `Suppression impossible : ${total} ${plural(total, 'booking est lié', 'bookings sont liés')} à ce client.`;
  }
  if (deleted === total) {
    return `Suppression impossible : ${total} ${plural(total, 'booking supprimé reste lié', 'bookings supprimés restent liés')} à ce client (historique conservé).`;
  }
  return `Suppression impossible : ${total} bookings sont liés à ce client, dont ${deleted} ${plural(deleted, 'supprimé', 'supprimés')}.`;
}

function mapUrl(parts) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts.join(', '))}`;
}

export default function ClientDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  // Retour à la page d'origine (liste filtrée, fiche booking, notifications…), sinon à la liste.
  const origin = useOrigin('/clients');
  const validId = parseClientId(id);
  // Formulaires ouverts d'ici (Modifier, Nouveau booking) : « Annuler » y ramène.
  const here = useHereAsReturn();

  const { can } = useAuth();
  const canUpdate = can('clients:update');
  const canDelete = can('clients:delete');
  const { showToast } = useToast();

  const { data: client, isLoading, isError, error, refetch } = useClient(validId);
  const deleteClient = useDeleteClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  const backLink = (
    <Link to={origin.to} state={origin.state} className={`${BUTTON} col-span-2 border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
      <ArrowLeftIcon className="h-4 w-4" />
      {origin.label}
    </Link>
  );

  if (!validId || (isError && error?.status === 404)) {
    return <ClientNotFound backLink={backLink} />;
  }

  if (isError) {
    return (
      <div className="mx-auto max-w-6xl">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="text-lg font-semibold text-red-800">Impossible de charger ce client</h1>
          <p role="alert" className="mt-1 text-sm text-red-700">{error?.message || 'Impossible de charger ce client.'}</p>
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

  if (isLoading || !client) return <DetailSkeleton />;

  const linkedBookings = Number(client.bookings_count) || 0;
  const deletedBookings = Number(client.deleted_bookings_count) || 0;
  const deleteBlocked = linkedBookings > 0;

  function openDelete() {
    setDeleteError(null);
    setConfirmOpen(true);
  }

  function confirmDelete() {
    setDeleteError(null);
    deleteClient.mutate(client.id, {
      onSuccess: () => {
        showToast(`Client « ${client.name} » supprimé.`);
        // Retour à la page d'origine (filtres compris) ; elle ne montre plus ce client.
        navigate(origin.to, { replace: true, state: origin.state });
      },
      onError: (err) => setDeleteError(err.message || 'Suppression impossible.'),
    });
  }

  return (
    <div className="mx-auto max-w-6xl">
      <Breadcrumbs items={[{ label: 'Clients', to: origin.listHref }, { label: client.name }]} />

      <header className="mt-3 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <span
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-800 to-slate-950 text-lg font-semibold tracking-wide text-white shadow-sm"
            aria-hidden="true"
          >
            {initials(client.name)}
          </span>
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{client.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-slate-700 ring-1 ring-inset ring-slate-200">
                {client.code}
              </span>
              {client.type && <StatusBadge status={client.type} colorMap={CLIENT_TYPE_COLORS} labelMap={CLIENT_TYPE_LABELS} />}
              {client.created_at && (
                <span className="text-xs text-slate-500">Client depuis le {longDate.format(new Date(client.created_at))}</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 lg:items-end">
          {/* Mobile : « Retour » sur toute la largeur, puis Modifier et Supprimer côte à côte. */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {backLink}
            {canUpdate && (
              <Link
                to={`/clients/${client.id}/edit`}
                state={{ from: location.state?.from, fromState: location.state?.fromState, returnTo: here }}
                className={`${BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:bg-slate-950 ${canDelete ? '' : 'col-span-2'}`}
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
                className={`${BUTTON} border border-red-200 bg-white text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-500 disabled:hover:bg-white`}
              >
                <TrashIcon className="h-4 w-4" />
                Supprimer
              </button>
            )}
          </div>
          {canDelete && deleteBlocked && (
            <p id="delete-blocked" className="flex items-start gap-1.5 text-xs text-slate-600">
              <LockIcon className="mt-px h-3.5 w-3.5" />
              {deleteBlockedReason(linkedBookings, deletedBookings)}
            </p>
          )}
        </div>
      </header>

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-3">
        <ClientCard client={client} />
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <ClientBookings clientId={validId} deletedCount={deletedBookings} canCreate={can('bookings:create')} returnTo={here} />
          {can('billing:read') && (
            <RelatedFiles
              filter={{ client_id: validId }}
              newLink={can('billing:create') ? `/facturation/dossiers/nouveau?client_id=${validId}` : undefined}
              emptyText="Aucun dossier de facturation pour ce client."
            />
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Supprimer ce client ?"
        message={`Le client « ${client.name} » (${client.code}) sera définitivement supprimé. Un client lié à des conteneurs ou des ventes ne peut pas l'être.`}
        confirmLabel="Supprimer"
        loading={deleteClient.isPending}
        error={deleteError}
        onConfirm={confirmDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}

function ClientCard({ client }) {
  const phones = [client.phone, client.phone_2].filter(Boolean);
  const cityLine = [client.city, client.region].filter(Boolean).join(', ');
  const addressParts = [client.street, cityLine, client.country].filter(Boolean);
  // Le pays seul (valeur par défaut) ne localise rien.
  const hasAddress = Boolean(client.street || cityLine);
  const legalIds = [
    ['NIU', client.niu],
    ['RCCM', client.rccm],
    ['CNI', client.cni_number],
  ].filter(([, value]) => value);

  return (
    <aside aria-labelledby="client-card-title" className="rounded-xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-6">
      <h2 id="client-card-title" className="border-b border-slate-100 px-5 py-4 text-base font-semibold text-slate-900">
        Coordonnées
      </h2>
      <dl className="divide-y divide-slate-100">
        <InfoRow icon={<PhoneIcon className="h-4 w-4" />} label={phones.length > 1 ? 'Téléphones' : 'Téléphone'}>
          {phones.length > 0 ? (
            <ul className="space-y-1">
              {phones.map((phone) => (
                <li key={phone}>
                  <a href={phoneHref(phone)} className={`rounded font-medium tabular-nums text-slate-900 hover:underline ${FOCUS_RING}`}>
                    {formatPhone(phone)}
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <Missing>Aucun téléphone</Missing>
          )}
        </InfoRow>

        <InfoRow icon={<MailIcon className="h-4 w-4" />} label="E-mail">
          {client.email ? (
            <a href={`mailto:${client.email}`} className={`rounded font-medium break-all text-slate-900 hover:underline ${FOCUS_RING}`}>
              {client.email}
            </a>
          ) : (
            <Missing>Aucun e-mail</Missing>
          )}
        </InfoRow>

        <InfoRow icon={<MapPinIcon className="h-4 w-4" />} label="Adresse">
          {hasAddress ? (
            <div data-testid="client-address">
              <address className="not-italic leading-relaxed text-slate-900">
                {addressParts.map((part) => (
                  <span key={part} className="block break-words">
                    {part}
                  </span>
                ))}
              </address>
              <a
                href={mapUrl(addressParts)}
                target="_blank"
                rel="noopener noreferrer"
                className={`mt-2 inline-flex min-h-11 items-center gap-1 rounded text-sm font-medium text-slate-600 hover:text-slate-900 hover:underline sm:min-h-0 ${FOCUS_RING}`}
              >
                Voir sur la carte
                <ExternalLinkIcon className="h-3.5 w-3.5" />
                <span className="sr-only">(nouvel onglet)</span>
              </a>
            </div>
          ) : (
            <Missing>Aucune adresse</Missing>
          )}
        </InfoRow>

        <InfoRow icon={<IdCardIcon className="h-4 w-4" />} label="Identité légale">
          {legalIds.length > 0 ? (
            <dl data-testid="client-legal" className="space-y-1">
              {legalIds.map(([label, value]) => (
                <div key={label} className="flex flex-wrap items-baseline gap-x-2">
                  <dt className="text-xs text-slate-500">{label}</dt>
                  <dd className="font-mono text-sm break-all text-slate-900">{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <Missing>Non renseignée : exigée à l’émission d’une facture.</Missing>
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

// Statut et page dans l'URL de la fiche : retrouvés au retour d'un formulaire
// ou du bouton « précédent » (standard des listes).
function readBookingFilters(searchParams) {
  const status = searchParams.get('status');
  const page = Number(searchParams.get('page'));
  return {
    status: STATUS_FILTERS.some((filter) => filter.value && filter.value === status) ? status : '',
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

function ClientBookings({ clientId, deletedCount, canCreate, returnTo }) {
  const { filters: urlFilters, updateParams, handleFilterChange } = useListParams(readBookingFilters);
  const { status, page } = urlFilters;
  const setPage = (next) => updateParams({ page: next });
  const filters = { client_id: clientId, ...(status && { status }), page, limit: BOOKINGS_PAGE_SIZE };
  const { data, isLoading, isFetching, isError, error, refetch } = useBookings(filters);

  const bookings = data?.bookings ?? [];
  const total = data?.pagination?.total ?? 0;
  const activeFilter = STATUS_FILTERS.find((filter) => filter.value === status);

  function selectStatus(value) {
    handleFilterChange('status', value);
  }

  const columns = [
    {
      key: 'booking_number',
      label: 'N° Booking',
      render: (row) => <BookingLink booking={row} />,
    },
    { key: 'shipping_company', label: 'Compagnie', wrap: true },
    { key: 'start_date', label: 'Début', render: (row) => <span className="tabular-nums">{formatDate(row.start_date)}</span> },
    { key: 'end_date', label: 'Fin', render: (row) => <span className="tabular-nums">{formatDate(row.end_date)}</span> },
    { key: 'status', label: 'Statut', render: (row) => <StatusBadge status={row.status} /> },
  ];

  return (
    <section aria-labelledby="client-bookings-title" className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h2 id="client-bookings-title" className="text-base font-semibold text-slate-900">
            Bookings
          </h2>
          {/* Zone toujours présente : seul son texte change, le nouveau total est donc annoncé. */}
          <p data-testid="bookings-count" className="min-h-5 text-sm tabular-nums text-slate-500" aria-live="polite">
            {isLoading || isError ? '' : `${total} booking${total > 1 ? 's' : ''}`}
          </p>
          {canCreate && (
            <Link
              to={`/bookings/new?client_id=${clientId}`}
              state={{ returnTo }}
              className={`mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 sm:min-h-9 ${FOCUS_RING}`}
            >
              <PlusIcon className="h-4 w-4" />
              Nouveau booking
            </Link>
          )}
        </div>
        <div role="group" aria-label="Filtrer par statut" className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 sm:flex sm:self-start">
          {STATUS_FILTERS.map((filter) => {
            const active = filter.value === status;
            return (
              <button
                key={filter.value}
                type="button"
                aria-pressed={active}
                onClick={() => selectStatus(filter.value)}
                className={`min-h-11 cursor-pointer whitespace-nowrap rounded-md px-1 sm:min-h-9 text-[13px] font-medium transition sm:px-3 sm:text-sm ${FOCUS_RING} ${
                  active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-3 sm:p-5">
        {isError ? (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-5 text-center">
            <p className="text-sm text-red-700">{error?.message || 'Impossible de charger les bookings.'}</p>
            <button type="button" onClick={() => refetch()} className={`${BUTTON} mt-3 border border-red-300 bg-white text-red-700 hover:bg-red-100`}>
              Réessayer
            </button>
          </div>
        ) : isLoading ? (
          <Loader inline label="Chargement des bookings…" />
        ) : bookings.length === 0 ? (
          <div className="flex flex-col items-center px-4 py-10 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
              <SearchIcon className="h-5 w-5" />
            </span>
            <p className="mt-3 text-sm text-slate-600">
              {!status && deletedCount > 0 ? 'Aucun booking actif pour ce client.' : `Aucun booking${activeFilter?.empty} pour ce client.`}
            </p>
            {!status && deletedCount > 0 && (
              <p className="mt-1 text-xs text-slate-500">
                {deletedCount} {plural(deletedCount, 'booking supprimé est conservé', 'bookings supprimés sont conservés')} pour l’historique.
              </p>
            )}
          </div>
        ) : (
          <div aria-busy={isFetching} className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : ''}`}>
            {/* Tableau (≥ 768 px) */}
            <div className="hidden md:block">
              <Table columns={columns} data={bookings} stack={false} />
            </div>
            {/* Mobile : cartes */}
            <ul className="space-y-3 md:hidden">
              {bookings.map((booking) => (
                <li key={booking.id} className="rounded-lg border border-slate-200 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <BookingLink booking={booking} />
                    <StatusBadge status={booking.status} />
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{booking.shipping_company}</p>
                  <p className="mt-2 text-xs tabular-nums text-slate-500">
                    {formatDate(booking.start_date)} → {formatDate(booking.end_date)}
                  </p>
                </li>
              ))}
            </ul>
            {total > BOOKINGS_PAGE_SIZE && (
              <Pagination page={page} limit={BOOKINGS_PAGE_SIZE} total={total} onPageChange={setPage} />
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function BookingLink({ booking }) {
  return (
    <OriginLink
      to={`/bookings/${booking.id}`}
      className={`inline-flex min-h-11 items-center rounded font-mono text-sm font-medium text-slate-900 hover:underline md:min-h-6 ${FOCUS_RING}`}
    >
      {booking.booking_number}
    </OriginLink>
  );
}

// Squelette à la forme de la page : rien ne saute à l'arrivée des données.
function DetailSkeleton() {
  const bar = 'rounded bg-slate-200 motion-safe:animate-pulse';
  return (
    <div role="status" aria-busy="true" aria-label="Chargement du client" className="mx-auto max-w-6xl">
      <span className="sr-only">Chargement du client…</span>
      <div aria-hidden="true">
        <div className={`h-4 w-40 ${bar}`} />
        <div className="mt-4 flex items-center gap-4">
          <div className="h-14 w-14 rounded-2xl bg-slate-200 motion-safe:animate-pulse" />
          <div className="space-y-2">
            <div className={`h-7 w-64 ${bar}`} />
            <div className={`h-5 w-40 ${bar}`} />
          </div>
        </div>
        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          <div className="h-72 rounded-xl border border-slate-200 bg-white" />
          <div className="h-72 rounded-xl border border-slate-200 bg-white lg:col-span-2" />
        </div>
      </div>
    </div>
  );
}
