import { useCallback, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useContainerListStats, useContainers, useDeleteContainer } from '../hooks/useContainers';
import { useBookingSearch } from '../hooks/useBookingSearch';
import { useClientSearch } from '../hooks/useClientSearch';
import { useListParams, usePageClamp } from '../hooks/useListParams';
import { useHereAsReturn } from '../hooks/useReturnTo';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Table from '../components/Table';
import Pagination from '../components/Pagination';
import FilterBar from '../components/FilterBar';
import StatCard from '../components/StatCard';
import ConfirmDialog from '../components/ConfirmDialog';
import IconAction from '../components/IconAction';
import CardAction from '../components/CardAction';
import CardRow from '../components/CardRow';
import EmptyState from '../components/EmptyState';
import { DraftsButton } from '../components/DraftsNotice';
import ExportMenu from '../components/ExportMenu';
import {
  BookingRef,
  ContainerCategoryBadge,
  ContainerStateLabel,
  ContainerTypeTag,
  MovementBadge,
  ProcessingBadge,
} from '../components/ContainerBadges';
import {
  ArrowInIcon,
  ArrowOutIcon,
  ClockIcon,
  ContainerIcon,
  DocumentIcon,
  EyeIcon,
  PackageIcon,
  PackageOpenIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from '../components/icons';
import {
  CONTAINER_CATEGORY_OPTIONS,
  CONTAINER_CATEGORY_VALUES,
  CONTAINER_STATE_OPTIONS,
  CONTAINER_TYPE_OPTIONS,
  CONTAINER_TYPE_VALUES,
  PROCESSING_STATUS_OPTIONS,
} from '../utils/containerTypes';
import { canDeleteContainer, canEditContainer } from '../utils/containerAccess';
import { formatDateTime } from '../utils/date';
import { PAGE_SIZES, readId, readPagination, readText } from '../utils/listParams';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

const STATE_VALUES = CONTAINER_STATE_OPTIONS.map((option) => option.value);
const STATUS_VALUES = PROCESSING_STATUS_OPTIONS.map((option) => option.value);
// Dernier mouvement : IN = sur le parc, OUT = sorti (traité ou non).
const MOVEMENT_VALUES = ['IN', 'OUT'];
// Sélecteur segmenté : le filtre le plus utilisé, en un seul toucher.
const STATUS_TABS = [
  { value: '', label: 'Tous' },
  { value: 'en_attente', label: 'En attente' },
  { value: 'en_cours', label: 'En cours' },
  { value: 'traite', label: 'Traités' },
];

/**
 * Filtres lus dans l'URL, nettoyés : une URL modifiée à la main ne doit pas
 * provoquer un 400 de l'API (type inconnu, id non numérique, limite hors bornes…).
 */
function readFilters(searchParams) {
  const filters = {};
  const status = searchParams.get('status');
  if (STATUS_VALUES.includes(status)) filters.status = status;
  const type = searchParams.get('type');
  if (CONTAINER_TYPE_VALUES.includes(type)) filters.type = type;
  const state = searchParams.get('state');
  if (STATE_VALUES.includes(state)) filters.state = state;
  const movement = searchParams.get('movement');
  if (MOVEMENT_VALUES.includes(movement)) filters.movement = movement;
  const category = searchParams.get('category');
  if (CONTAINER_CATEGORY_VALUES.includes(category)) filters.category = category;
  const bookingId = readId(searchParams.get('booking_id'));
  if (bookingId) filters.booking_id = bookingId;
  const clientId = readId(searchParams.get('client_id'));
  if (clientId) filters.client_id = clientId;
  const search = readText(searchParams.get('search'));
  if (search) filters.search = search;
  return { ...filters, ...readPagination(searchParams) };
}

function countLabel(total) {
  return `${total} conteneur${total > 1 ? 's' : ''}`;
}

const share = (count, total) => (total > 0 ? `${Math.round((count / total) * 100)} % des conteneurs` : undefined);

export default function Containers() {
  const navigate = useNavigate();
  const location = useLocation();
  // La fiche ramène à cette liste, filtres et page compris.
  const linkState = { from: `${location.pathname}${location.search}` };
  // Formulaires ouverts d'ici : « Annuler » y ramène, filtres compris.
  const here = useHereAsReturn();
  const formState = { ...linkState, returnTo: here };
  // Actions affichées selon les droits ; le serveur refuse de toute façon (403).
  const { can, user } = useAuth();
  const canCreate = can('containers:create');
  const { showToast } = useToast();
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState(null);

  const { filters, updateParams, handleFilterChange, resetFilters } = useListParams(readFilters);
  const hasFilters = Object.keys(filters).some((key) => key !== 'page' && key !== 'limit');

  const { data, isLoading, isFetching, isError, error, refetch } = useContainers(filters);
  const deleteContainer = useDeleteContainer();
  const stats = useContainerListStats();
  const bookingSearch = useBookingSearch(filters.booking_id ?? '');
  const clientSearch = useClientSearch(filters.client_id ?? '');

  const containers = data?.containers ?? [];
  const pagination = data?.pagination ?? { page: filters.page, limit: filters.limit, total: 0 };
  usePageClamp({ data, isFetching, total: pagination.total, limit: pagination.limit, page: filters.page, updateParams });

  // L'état (Plein / Vide) se choisit par les cartes (pas de liste déroulante en double).
  const filterFields = [
    { key: 'search', label: 'Recherche', type: 'text', placeholder: 'N° conteneur, booking…', primary: true, grow: true },
    {
      key: 'booking_id',
      label: 'Booking',
      type: 'combobox',
      options: bookingSearch.options,
      onSearch: bookingSearch.onSearch,
      loading: bookingSearch.loading,
      // Le libellé arrive avec la fiche du booking ; en attendant, son numéro.
      selectedLabel: bookingSearch.selectedLabel ?? (filters.booking_id ? `Booking #${filters.booking_id}` : null),
      placeholder: 'Tous les bookings',
    },
    {
      key: 'client_id',
      label: 'Expéditeur',
      type: 'combobox',
      options: clientSearch.options,
      onSearch: clientSearch.onSearch,
      loading: clientSearch.loading,
      selectedLabel: clientSearch.selectedLabel ?? (filters.client_id ? `Client #${filters.client_id}` : null),
      placeholder: 'Tous les expéditeurs',
    },
    { key: 'type', label: 'Type', type: 'select', options: CONTAINER_TYPE_OPTIONS, placeholder: 'Tous les types' },
    { key: 'category', label: 'Catégorie', type: 'select', options: CONTAINER_CATEGORY_OPTIONS, placeholder: 'Toutes les catégories' },
  ];

  // Indicateurs : tous les conteneurs (pas la page filtrée) ; un clic filtre la liste par état ou par
  // dernier mouvement (les deux se combinent) ; « Total » retire l'un et l'autre.
  const kpi = stats.data;
  const kpiLoading = stats.isLoading;
  const kpiValue = (value) => (stats.isError ? '—' : (value ?? 0));
  const toggleState = (state) => handleFilterChange('state', filters.state === state ? '' : state);
  const toggleMovement = (movement) => handleFilterChange('movement', filters.movement === movement ? '' : movement);
  const showAll = () => updateParams({ state: '', movement: '', page: 1 });

  const actions = (container) => ({
    canEdit: canEditContainer(can, user, container),
    canDelete: canDeleteContainer(can, container),
  });

  function openDeleteDialog(container) {
    setDeleteError(null);
    setDeleteTarget(container);
  }

  const closeDeleteDialog = useCallback(() => {
    setDeleteTarget(null);
    setDeleteError(null);
  }, []);

  function handleDeleteConfirm() {
    if (!deleteTarget) return;
    const { id, container_number: number } = deleteTarget;
    setDeleteError(null);
    deleteContainer.mutate(id, {
      onSuccess: () => {
        setDeleteTarget(null);
        showToast(`Conteneur « ${number} » supprimé.`);
      },
      onError: (err) => setDeleteError(err.message || 'Suppression impossible.'),
    });
  }

  const openCreate = () => navigate('/containers/new', { state: { returnTo: here } });

  const columns = [
    {
      key: 'container_number',
      label: 'Conteneur',
      wrap: true,
      render: (container) => (
        <div className="min-w-0">
          <ContainerNumberLink container={container} state={linkState} />
          {container.merchandise && <p className="max-w-56 truncate text-xs text-slate-500" title={container.merchandise}>{container.merchandise}</p>}
        </div>
      ),
    },
    {
      key: 'specs',
      label: 'Caractéristiques',
      render: (container) => (
        <div className="flex flex-wrap items-center gap-2">
          <ContainerTypeTag type={container.type} />
          <ContainerStateLabel state={container.state} />
          <ContainerCategoryBadge category={container.category} />
        </div>
      ),
    },
    {
      key: 'booking',
      label: 'Booking · Clients',
      wrap: true,
      render: (container) => (
        <div className="min-w-0">
          <BookingRef id={container.booking_id} number={container.booking_number} deleted={Boolean(container.booking_deleted_at)} />
          <ClientName container={container} className="break-words text-xs" />
          {container.consignee_name && (
            <span className="block break-words text-xs text-slate-700">
              <span className="text-slate-500">Pour </span>
              {container.consignee_name}
            </span>
          )}
        </div>
      ),
    },
    {
      // Dernier mouvement du conteneur : IN (arrivée) ou OUT (sortie), avec sa date. L'arrivée reste
      // affichée sur la fiche du conteneur et dans les bookings.
      key: 'last_movement_type',
      label: 'Mouvement',
      render: (container) => <MovementBadge type={container.last_movement_type} at={container.last_movement_at} formatDate={formatDateTime} />,
    },
    { key: 'status', label: 'Statut', render: (container) => <ProcessingBadge container={container} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (container) => {
        const { canEdit, canDelete } = actions(container);
        const number = container.container_number;
        return (
          <div className="-ml-2 flex items-center gap-1">
            <IconAction to={`/containers/${container.id}`} state={linkState} tone="view" label={`Voir ${number}`} title="Voir">
              <EyeIcon className="h-4 w-4" />
            </IconAction>
            {canEdit && (
              <IconAction to={`/containers/${container.id}/edit`} state={formState} tone="edit" label={`Modifier ${number}`} title="Modifier">
                <PencilIcon className="h-4 w-4" />
              </IconAction>
            )}
            {canDelete && (
              <IconAction onClick={() => openDeleteDialog(container)} label={`Supprimer ${number}`} title="Supprimer" tone="danger">
                <TrashIcon className="h-4 w-4" />
              </IconAction>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="mx-auto max-w-7xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Conteneurs</h1>
          <p className="mt-1 text-sm text-slate-500" aria-live="polite">
            {isLoading ? (
              <span className="inline-block h-4 w-24 rounded bg-slate-200 align-middle motion-safe:animate-pulse" aria-hidden="true" />
            ) : (
              <>
                <span className="font-medium tabular-nums text-slate-700">{countLabel(pagination.total)}</span>
                <span className="hidden sm:inline"> · arrivées et enlèvements au port</span>
              </>
            )}
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {/* Export : pour tout compte qui lit le module ; le serveur revérifie le droit. */}
          <ExportMenu module="containers" filters={filters} empty={data?.pagination?.total === 0} />
          {canCreate && (
            <>
              <DraftsButton resource="containers" />
              <button
                type="button"
                onClick={openCreate}
                className={`inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 active:bg-slate-950 sm:w-auto ${FOCUS_RING}`}
              >
                <PlusIcon className="h-4 w-4" />
                Nouveau conteneur
              </button>
            </>
          )}
        </div>
      </header>

      <section aria-label="Indicateurs des conteneurs" className="mt-6">
        {/* Téléphone et tablette : le total sur toute la largeur, puis Pleins / Vides et IN / OUT par paires ;
            grand écran : une seule rangée. */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5 [&>*:first-child]:col-span-2 sm:[&>*:first-child]:col-span-4 lg:[&>*:first-child]:col-span-1">
          <StatCard
            variant="kpi"
            label="Total conteneurs"
            value={kpiValue(kpi?.total)}
            hint={kpi ? (kpi.pending > 0 ? `${kpi.pending} à traiter` : 'Tous traités') : undefined}
            icon={<ContainerIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="slate"
            loading={kpiLoading}
            active={!filters.state && !filters.movement}
            onClick={showAll}
          />
          <StatCard
            variant="kpi"
            label="Pleins"
            value={kpiValue(kpi?.by_state?.PLEIN)}
            hint={kpi ? share(kpi.by_state?.PLEIN ?? 0, kpi.total) : undefined}
            icon={<PackageIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="blue"
            loading={kpiLoading}
            active={filters.state === 'PLEIN'}
            onClick={() => toggleState('PLEIN')}
          />
          <StatCard
            variant="kpi"
            label="Vides"
            value={kpiValue(kpi?.by_state?.VIDE)}
            hint={kpi ? share(kpi.by_state?.VIDE ?? 0, kpi.total) : undefined}
            icon={<PackageOpenIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="teal"
            loading={kpiLoading}
            active={filters.state === 'VIDE'}
            onClick={() => toggleState('VIDE')}
          />
          {/* Mêmes couleurs que les badges de mouvement : IN vert, OUT bleu ciel. */}
          <StatCard
            variant="kpi"
            label="IN · sur le parc"
            value={kpiValue(kpi?.by_movement?.IN)}
            hint={kpi ? share(kpi.by_movement?.IN ?? 0, kpi.total) : undefined}
            icon={<ArrowInIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="emerald"
            loading={kpiLoading}
            active={filters.movement === 'IN'}
            onClick={() => toggleMovement('IN')}
          />
          <StatCard
            variant="kpi"
            label="OUT · sortis"
            value={kpiValue(kpi?.by_movement?.OUT)}
            hint={kpi ? `dont ${kpi.by_status?.traite ?? 0} traité${(kpi.by_status?.traite ?? 0) > 1 ? 's' : ''}` : undefined}
            icon={<ArrowOutIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="sky"
            loading={kpiLoading}
            active={filters.movement === 'OUT'}
            onClick={() => toggleMovement('OUT')}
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

      <div role="group" aria-label="Filtrer par statut" className="mt-4 grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 p-1 sm:inline-grid sm:w-auto sm:grid-flow-col">
        {STATUS_TABS.map((tab) => {
          const active = (filters.status ?? '') === tab.value;
          return (
            <button
              key={tab.value || 'all'}
              type="button"
              aria-pressed={active}
              onClick={() => handleFilterChange('status', tab.value)}
              className={`min-h-11 cursor-pointer whitespace-nowrap rounded-md px-3 text-sm font-medium transition sm:min-h-9 sm:px-5 ${FOCUS_RING} ${
                active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="mt-4">
        <FilterBar collapsible fields={filterFields} filters={filters} onFilterChange={handleFilterChange} onReset={resetFilters} />
      </div>

      <section aria-label="Liste des conteneurs" className="mt-4">
        {isError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
            <p className="text-sm text-red-700">{error?.message || 'Impossible de charger les conteneurs.'}</p>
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
        ) : containers.length === 0 ? (
          <EmptyState
            title="Aucun conteneur trouvé"
            hasFilters={hasFilters}
            filteredMessage="Aucun conteneur ne correspond à ces filtres. Essayez un autre numéro, un autre booking ou un autre statut."
            emptyMessage="Enregistrez votre premier conteneur : il sera rattaché à un booking."
            readOnlyMessage="Aucun conteneur n'est encore enregistré."
            createLabel="Créer un conteneur"
            icon={<ContainerIcon className="h-6 w-6" />}
            onReset={resetFilters}
            onCreate={canCreate ? openCreate : undefined}
          />
        ) : (
          <div data-testid="containers-results" aria-busy={isFetching} className="relative">
            {/* Changement de page ou de filtre : l'ancienne liste reste lisible, atténuée. */}
            {isFetching && (
              <div className="absolute inset-x-0 -top-2 h-0.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                <div className="h-full w-1/3 rounded-full bg-slate-600 motion-safe:animate-pulse" />
              </div>
            )}
            <div className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : 'opacity-100'}`}>
              {/* Grand écran (≥ 1280 px) : tableau */}
              <div className="hidden overflow-hidden rounded-xl shadow-sm xl:block">
                <Table columns={columns} data={containers} emptyMessage="Aucun conteneur trouvé." />
              </div>

              {/* Mobile, tablette et petit portable : cartes */}
              <ul aria-label="Conteneurs" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:hidden">
                {containers.map((container) => (
                  <li key={container.id}>
                    <ContainerCard
                      container={container}
                      linkState={linkState}
                      formState={formState}
                      {...actions(container)}
                      onDelete={() => openDeleteDialog(container)}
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
        title="Supprimer ce conteneur ?"
        message={
          deleteTarget
            ? `Le conteneur « ${deleteTarget.container_number} » (${deleteTarget.type}, booking ${deleteTarget.booking_number ?? '—'}) sera définitivement supprimé. Un conteneur qui a un historique de mouvements ou qui est lié à une vente ne peut pas l'être.`
            : ''
        }
        confirmLabel="Supprimer"
        loading={deleteContainer.isPending}
        error={deleteError}
        onConfirm={handleDeleteConfirm}
        onCancel={closeDeleteDialog}
      />
    </div>
  );
}

function ContainerNumberLink({ container, state, className = '' }) {
  return (
    <Link
      to={`/containers/${container.id}`}
      state={state}
      className={`inline-flex min-h-6 items-center rounded font-mono font-semibold tracking-wide text-slate-900 hover:text-slate-700 hover:underline ${FOCUS_RING} ${className}`}
    >
      {container.container_number}
    </Link>
  );
}

function ContainerCard({ container, linkState, formState, canEdit, canDelete, onDelete }) {
  const number = container.container_number;
  return (
    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md">
      <div className="flex items-start gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-slate-100 to-slate-200 text-slate-600 ring-1 ring-inset ring-slate-300/60"
          aria-hidden="true"
        >
          <ContainerIcon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <ContainerNumberLink container={container} state={linkState} className="min-h-11 break-all sm:min-h-6" />
            <ProcessingBadge container={container} />
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <ContainerTypeTag type={container.type} />
            <ContainerStateLabel state={container.state} />
            <ContainerCategoryBadge category={container.category} />
          </div>
        </div>
      </div>

      <dl className="mt-4 flex-1 space-y-2 text-sm">
        <CardRow icon={<DocumentIcon className="h-4 w-4" />} label="Booking" tall>
          <BookingRef
            id={container.booking_id}
            number={container.booking_number}
            deleted={Boolean(container.booking_deleted_at)}
            className="min-h-11 sm:min-h-6"
          />
        </CardRow>
        <CardRow icon={<ArrowOutIcon className="h-4 w-4" />} label="Expéditeur">
          <ClientName container={container} className="break-words" />
        </CardRow>
        {container.consignee_name && (
          <CardRow icon={<ArrowInIcon className="h-4 w-4" />} label="Destinataire">
            <span className="break-words text-slate-700">
              <span className="text-slate-500">Pour </span>
              {container.consignee_name}
            </span>
          </CardRow>
        )}
        <CardRow icon={<ClockIcon className="h-4 w-4" />} label="Mouvement">
          <MovementBadge type={container.last_movement_type} at={container.last_movement_at} formatDate={formatDateTime} />
        </CardRow>
        {container.merchandise && (
          <CardRow icon={<PackageIcon className="h-4 w-4" />} label="Marchandise">
            <span className="break-words text-slate-700">{container.merchandise}</span>
          </CardRow>
        )}
      </dl>

      <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3 min-[375px]:grid min-[375px]:grid-cols-2 min-[375px]:[&>*:last-child:nth-child(odd)]:col-span-2">
        <CardAction to={`/containers/${container.id}`} state={linkState} tone="view" label={`Voir ${number}`} text="Voir" icon={<EyeIcon className="h-4 w-4" />} />
        {canEdit && (
          <CardAction
            to={`/containers/${container.id}/edit`}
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

/** Expéditeur : client du conteneur, sinon celui de son booking (le cas courant), signalé comme tel. */
function ClientName({ container, className = '' }) {
  if (container.client_name) return <span className={`block text-slate-700 ${className}`}>{container.client_name}</span>;
  if (container.booking_client_name) {
    return (
      <span className={`block text-slate-700 ${className}`}>
        {container.booking_client_name} <span className="text-slate-500">(client du booking)</span>
      </span>
    );
  }
  return <span className={`block text-slate-500 ${className}`}>Sans expéditeur</span>;
}

// `tall` : la valeur est un lien de 44 px de haut sur mobile (cible tactile) ; l'icône s'y centre.
// Squelette à la forme exacte du contenu : rien ne saute quand les données arrivent.
function ListSkeleton() {
  const rows = Array.from({ length: 6 }, (_, index) => index);
  const bar = 'rounded bg-slate-200 motion-safe:animate-pulse';
  return (
    <div role="status" aria-busy="true" aria-label="Chargement des conteneurs">
      <span className="sr-only">Chargement des conteneurs…</span>
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm xl:block" aria-hidden="true">
        <div className="h-11 border-b border-slate-200 bg-slate-50" />
        {rows.map((row) => (
          <div key={row} className="flex items-center gap-6 border-b border-slate-100 px-4 py-3 last:border-0">
            <div className={`h-4 w-32 ${bar}`} />
            <div className="flex flex-1 gap-2">
              <div className={`h-5 w-12 ${bar}`} />
              <div className={`h-5 w-24 ${bar}`} />
            </div>
            <div className={`h-4 w-28 ${bar}`} />
            <div className={`h-4 w-28 ${bar}`} />
            <div className="h-6 w-20 rounded-full bg-slate-100 motion-safe:animate-pulse" />
            <div className="h-8 w-24 rounded bg-slate-100 motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:hidden" aria-hidden="true">
        {rows.map((row) => (
          <div key={row} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-slate-200 motion-safe:animate-pulse" />
              <div className="flex-1 space-y-2">
                <div className={`h-4 w-3/4 ${bar}`} />
                <div className="h-4 w-1/2 rounded bg-slate-100 motion-safe:animate-pulse" />
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <div className="h-4 w-2/3 rounded bg-slate-100 motion-safe:animate-pulse" />
              <div className="h-4 w-1/2 rounded bg-slate-100 motion-safe:animate-pulse" />
            </div>
            <div className="mt-4 h-11 rounded-lg bg-slate-100 motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}
