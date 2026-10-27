import { useCallback, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useClientListStats, useClients, useDeleteClient } from '../hooks/useClients';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Table from '../components/Table';
import Pagination from '../components/Pagination';
import FilterBar from '../components/FilterBar';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import ConfirmDialog from '../components/ConfirmDialog';
import IconAction from '../components/IconAction';
import CardAction from '../components/CardAction';
import CardRow from '../components/CardRow';
import EmptyState from '../components/EmptyState';
import { DraftsButton } from '../components/DraftsNotice';
import ExportMenu from '../components/ExportMenu';
import { useListParams, usePageClamp } from '../hooks/useListParams';
import { useHereAsReturn } from '../hooks/useReturnTo';
import { PAGE_SIZES, readPagination, readText } from '../utils/listParams';
import {
  BuildingIcon,
  EyeIcon,
  MailIcon,
  MapPinIcon,
  PencilIcon,
  PhoneIcon,
  PlusIcon,
  RouteIcon,
  TrashIcon,
  UserIcon,
  UsersIcon,
} from '../components/icons';
import { CLIENT_TYPE_COLORS, CLIENT_TYPE_LABELS, CLIENT_TYPE_VALUES } from '../utils/clientTypes';
import { formatPhone, phoneHref } from '../utils/phone';
import { initials } from '../utils/initials';

// Le type se choisit par les cartes (pas de liste déroulante en double).
const FILTER_FIELDS = [{ key: 'search', label: 'Recherche', type: 'text', placeholder: 'Nom ou code…', grow: true }];

// Cartes par catégorie : mêmes teintes que les badges (CLIENT_TYPE_COLORS).
const TYPE_CARDS = [
  { type: 'intermediaire', label: 'Intermédiaires', tone: 'amber', Icon: RouteIcon },
  { type: 'imp_exp', label: 'IMP/EXP', tone: 'sky', Icon: BuildingIcon },
  { type: 'hinterland', label: 'Hinterland', tone: 'teal', Icon: MapPinIcon },
  { type: 'particulier', label: 'Particuliers', tone: 'violet', Icon: UserIcon },
];

const share = (count, total) => (total > 0 ? `${Math.round((count / total) * 100)} % de l'ensemble` : undefined);

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

/**
 * Filtres lus dans l'URL, nettoyés : une URL modifiée à la main ne doit pas
 * provoquer un 400 de l'API (type inconnu, limite hors bornes…).
 */
function readFilters(searchParams) {
  const filters = {};
  const type = searchParams.get('type');
  if (CLIENT_TYPE_VALUES.includes(type)) filters.type = type;
  const search = readText(searchParams.get('search'));
  if (search) filters.search = search;
  return { ...filters, ...readPagination(searchParams) };
}

function countLabel(total) {
  return `${total} client${total > 1 ? 's' : ''}`;
}

export default function Clients() {
  const navigate = useNavigate();
  const location = useLocation();
  // La fiche client ramène à cette liste, filtres et page compris.
  const linkState = { from: `${location.pathname}${location.search}` };
  // Formulaires ouverts d'ici : « Annuler » y ramène, filtres compris.
  const here = useHereAsReturn();
  const formState = { ...linkState, returnTo: here };
  // Actions affichées selon les droits ; le serveur refuse de toute façon (403).
  const { can } = useAuth();
  const canCreate = can('clients:create');
  const canUpdate = can('clients:update');
  const canDelete = can('clients:delete');
  const { showToast } = useToast();
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState(null);

  const { filters, updateParams, handleFilterChange, resetFilters } = useListParams(readFilters);
  const hasFilters = Boolean(filters.type || filters.search);

  const { data, isLoading, isFetching, isError, error, refetch } = useClients(filters);
  const deleteClient = useDeleteClient();
  const stats = useClientListStats();

  const clients = data?.clients ?? [];
  const pagination = data?.pagination ?? { page: filters.page, limit: filters.limit, total: 0 };
  usePageClamp({ data, isFetching, total: pagination.total, limit: pagination.limit, page: filters.page, updateParams });

  // Indicateurs : tous les clients (pas la page filtrée) ; un clic filtre la liste par type.
  const kpi = stats.data;
  const kpiLoading = stats.isLoading;
  const kpiValue = (value) => (stats.isError ? '—' : (value ?? 0));
  const toggleType = (type) => handleFilterChange('type', filters.type === type ? '' : type);

  function openDeleteDialog(client) {
    setDeleteError(null);
    setDeleteTarget(client);
  }

  const closeDeleteDialog = useCallback(() => {
    setDeleteTarget(null);
    setDeleteError(null);
  }, []);

  function handleDeleteConfirm() {
    if (!deleteTarget) return;
    const { id, name } = deleteTarget;
    setDeleteError(null);
    deleteClient.mutate(id, {
      onSuccess: () => {
        setDeleteTarget(null);
        showToast(`Client « ${name} » supprimé.`);
      },
      onError: (err) => setDeleteError(err.message || 'Suppression impossible.'),
    });
  }

  const columns = [
    {
      key: 'code',
      label: 'Code',
      render: (client) => <ClientCode code={client.code} />,
    },
    {
      key: 'name',
      label: 'Nom',
      wrap: true,
      render: (client) => (
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={client.name} />
          <div className="min-w-0">
            <Link
              to={`/clients/${client.id}`} state={linkState}
              className={`flex min-h-6 items-center rounded font-medium text-slate-900 hover:text-slate-700 hover:underline ${FOCUS_RING}`}
            >
              {client.name}
            </Link>
            {client.email && <p className="truncate text-xs text-slate-500">{client.email}</p>}
          </div>
        </div>
      ),
    },
    { key: 'type', label: 'Catégorie', render: (client) => <TypeBadge type={client.type} /> },
    { key: 'phone', label: 'Téléphone', render: (client) => <PhoneCell client={client} /> },
    {
      key: 'city',
      label: 'Ville',
      render: (client) =>
        client.city ? (
          <div>
            <p className="text-slate-700">{client.city}</p>
            {client.region && <p className="text-xs text-slate-500">{client.region}</p>}
          </div>
        ) : (
          <span className="text-slate-500">—</span>
        ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (client) => (
        <div className="-ml-2 flex items-center gap-1">
          <IconAction to={`/clients/${client.id}`} state={linkState} tone="view" label={`Voir ${client.name}`} title="Voir">
            <EyeIcon className="h-4 w-4" />
          </IconAction>
          {canUpdate && (
            <IconAction to={`/clients/${client.id}/edit`} state={formState} tone="edit" label={`Modifier ${client.name}`} title="Modifier">
              <PencilIcon className="h-4 w-4" />
            </IconAction>
          )}
          {canDelete && (
            <IconAction onClick={() => openDeleteDialog(client)} label={`Supprimer ${client.name}`} title="Supprimer" tone="danger">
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
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Clients</h1>
          <p className="mt-1 text-sm text-slate-500" aria-live="polite">
            {isLoading ? (
              <span className="inline-block h-4 w-24 motion-safe:animate-pulse rounded bg-slate-200 align-middle" aria-hidden="true" />
            ) : (
              <>
                <span className="font-medium tabular-nums text-slate-700">{countLabel(pagination.total)}</span>
                <span className="hidden sm:inline"> · intermédiaires, importateurs / exportateurs, hinterland et particuliers</span>
              </>
            )}
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {/* Export : pour tout compte qui lit le module ; le serveur revérifie le droit. */}
          <ExportMenu module="clients" filters={filters} empty={data?.pagination?.total === 0} />
          {canCreate && (
            <>
              <DraftsButton resource="clients" />
              <button
                type="button"
                onClick={() => navigate('/clients/new', { state: { returnTo: here } })}
                className={`inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 active:bg-slate-950 sm:w-auto ${FOCUS_RING}`}
              >
                <PlusIcon className="h-4 w-4" />
                Nouveau client
              </button>
            </>
          )}
        </div>
      </header>

      <section aria-label="Indicateurs des clients" className="mt-6">
        {/* Téléphone : Total sur toute la largeur, puis les 4 catégories deux par deux. */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="col-span-2 flex lg:col-span-1 [&>*]:w-full">
            <StatCard
              variant="kpi"
              label="Total"
              value={kpiValue(kpi?.total)}
              hint={kpi ? 'Toutes catégories confondues' : undefined}
              icon={<UsersIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
              tone="slate"
              loading={kpiLoading}
              active={!filters.type}
              onClick={() => handleFilterChange('type', '')}
            />
          </div>
          {TYPE_CARDS.map(({ type, label, tone, Icon }) => (
            <StatCard
              key={type}
              variant="kpi"
              label={label}
              value={kpiValue(kpi?.by_type[type])}
              hint={kpi ? share(kpi.by_type[type], kpi.total) : undefined}
              icon={<Icon className="h-4 w-4 sm:h-5 sm:w-5" />}
              tone={tone}
              loading={kpiLoading}
              active={filters.type === type}
              onClick={() => toggleType(type)}
            />
          ))}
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
        <FilterBar fields={FILTER_FIELDS} filters={filters} onFilterChange={handleFilterChange} onReset={resetFilters} />
      </div>

      <section aria-label="Liste des clients" className="mt-4">
        {isError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
            <p className="text-sm text-red-700">{error?.message || 'Impossible de charger les clients.'}</p>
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
        ) : clients.length === 0 ? (
          <EmptyState
            title="Aucun client trouvé"
            hasFilters={hasFilters}
            filteredMessage="Aucun client ne correspond à ces filtres. Essayez un autre nom, un autre code ou un autre type."
            emptyMessage="Commencez par enregistrer votre premier client : son code sera généré automatiquement."
            readOnlyMessage="Aucun client n'est encore enregistré."
            createLabel="Créer un client"
            onReset={resetFilters}
            onCreate={canCreate ? () => navigate('/clients/new', { state: { returnTo: here } }) : undefined}
          />
        ) : (
          <div data-testid="clients-results" aria-busy={isFetching} className="relative">
            {/* Changement de page ou de filtre : l'ancienne liste reste lisible, atténuée. */}
            {isFetching && (
              <div className="absolute inset-x-0 -top-2 h-0.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                <div className="h-full w-1/3 motion-safe:animate-pulse rounded-full bg-slate-600" />
              </div>
            )}
            <div className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : 'opacity-100'}`}>
              {/* Grand écran (≥ 1280 px) : tableau */}
              <div className="hidden overflow-hidden rounded-xl shadow-sm xl:block">
                <Table columns={columns} data={clients} emptyMessage="Aucun client trouvé." />
              </div>

              {/* Mobile, tablette et petit portable : cartes */}
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:hidden">
                {clients.map((client) => (
                  <li key={client.id}>
                    <ClientCard
                      client={client}
                      linkState={linkState}
                      formState={formState}
                      canUpdate={canUpdate}
                      canDelete={canDelete}
                      onDelete={() => openDeleteDialog(client)}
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
        title="Supprimer ce client ?"
        message={
          deleteTarget
            ? `Le client « ${deleteTarget.name} » (${deleteTarget.code}) sera définitivement supprimé. Un client lié à des bookings, conteneurs ou ventes ne peut pas l'être.`
            : ''
        }
        confirmLabel="Supprimer"
        loading={deleteClient.isPending}
        error={deleteError}
        onConfirm={handleDeleteConfirm}
        onCancel={closeDeleteDialog}
      />
    </div>
  );
}

function ClientCode({ code }) {
  return (
    <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-slate-700 ring-1 ring-inset ring-slate-200">
      {code}
    </span>
  );
}

function Avatar({ name }) {
  return (
    <span
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-slate-100 to-slate-200 text-xs font-semibold text-slate-600 ring-1 ring-inset ring-slate-300/60"
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

function TypeBadge({ type }) {
  if (!type) return <span className="text-slate-500">—</span>;
  return <StatusBadge status={type} colorMap={CLIENT_TYPE_COLORS} labelMap={CLIENT_TYPE_LABELS} />;
}

function PhoneLink({ phone, className = '' }) {
  return (
    <a
      href={phoneHref(phone)}
      className={`rounded tabular-nums text-slate-700 hover:text-slate-900 hover:underline ${FOCUS_RING} ${className}`}
    >
      {formatPhone(phone)}
    </a>
  );
}

function PhoneCell({ client }) {
  if (!client.phone) return <span className="text-slate-500">—</span>;
  return (
    <div>
      <PhoneLink phone={client.phone} className="whitespace-nowrap" />
      {client.phone_2 && (
        <p className="text-xs text-slate-500" title={formatPhone(client.phone_2)}>
          +1 numéro
        </p>
      )}
    </div>
  );
}

function ClientCard({ client, linkState, formState, canUpdate, canDelete, onDelete }) {
  return (
    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md">
      <div className="flex items-start gap-3">
        <Avatar name={client.name} />
        <div className="min-w-0 flex-1">
          <Link
            to={`/clients/${client.id}`}
            state={linkState}
            className={`inline-flex min-h-11 items-center break-words rounded font-semibold leading-snug text-slate-900 hover:underline sm:min-h-6 ${FOCUS_RING}`}
          >
            {client.name}
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <ClientCode code={client.code} />
            <TypeBadge type={client.type} />
          </div>
        </div>
      </div>

      <dl className="mt-4 flex-1 space-y-2 text-sm">
        <CardRow icon={<PhoneIcon className="h-4 w-4" />} label="Téléphone">
          {client.phone ? (
            <span className="flex flex-wrap items-baseline gap-x-2">
              <PhoneLink phone={client.phone} className="-my-2.5 inline-flex min-h-11 items-center sm:my-0 sm:min-h-6" />
              {client.phone_2 && <span className="text-xs text-slate-500">+1 numéro</span>}
            </span>
          ) : (
            <span className="text-slate-500">Téléphone non renseigné</span>
          )}
        </CardRow>
        {client.email && (
          <CardRow icon={<MailIcon className="h-4 w-4" />} label="E-mail">
            <a href={`mailto:${client.email}`} className={`break-all rounded text-slate-700 hover:text-slate-900 hover:underline ${FOCUS_RING}`}>
              {client.email}
            </a>
          </CardRow>
        )}
        <CardRow icon={<MapPinIcon className="h-4 w-4" />} label="Ville">
          {client.city ? (
            <span className="break-words text-slate-700">{[client.city, client.region].filter(Boolean).join(', ')}</span>
          ) : (
            <span className="text-slate-500">Ville non renseignée</span>
          )}
        </CardRow>
      </dl>

      <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3 min-[375px]:grid min-[375px]:grid-cols-2 min-[375px]:[&>*:last-child:nth-child(odd)]:col-span-2">
        <CardAction to={`/clients/${client.id}`} state={linkState} tone="view" label={`Voir ${client.name}`} text="Voir" icon={<EyeIcon className="h-4 w-4" />} />
        {canUpdate && (
          <CardAction
            to={`/clients/${client.id}/edit`}
            state={formState}
            tone="edit"
            label={`Modifier ${client.name}`}
            text="Modifier"
            icon={<PencilIcon className="h-4 w-4" />}
          />
        )}
        {canDelete && (
          <CardAction onClick={onDelete} tone="danger" label={`Supprimer ${client.name}`} text="Supprimer" icon={<TrashIcon className="h-4 w-4" />} />
        )}
      </div>
    </article>
  );
}

// Squelette à la forme exacte du contenu : rien ne saute quand les données arrivent.
function ListSkeleton() {
  const rows = Array.from({ length: 6 }, (_, index) => index);
  return (
    <div role="status" aria-busy="true" aria-label="Chargement des clients">
      <span className="sr-only">Chargement des clients…</span>
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm xl:block" aria-hidden="true">
        <div className="h-11 border-b border-slate-200 bg-slate-50" />
        {rows.map((row) => (
          <div key={row} className="flex items-center gap-6 border-b border-slate-100 px-4 py-3 last:border-0">
            <div className="h-5 w-16 motion-safe:animate-pulse rounded bg-slate-200" />
            <div className="flex flex-1 items-center gap-3">
              <div className="h-9 w-9 motion-safe:animate-pulse rounded-full bg-slate-200" />
              <div className="h-4 w-48 motion-safe:animate-pulse rounded bg-slate-200" />
            </div>
            <div className="h-6 w-20 motion-safe:animate-pulse rounded-full bg-slate-100" />
            <div className="h-4 w-32 motion-safe:animate-pulse rounded bg-slate-200" />
            <div className="h-4 w-20 motion-safe:animate-pulse rounded bg-slate-200" />
            <div className="h-8 w-24 motion-safe:animate-pulse rounded bg-slate-100" />
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:hidden" aria-hidden="true">
        {rows.map((row) => (
          <div key={row} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 motion-safe:animate-pulse rounded-full bg-slate-200" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-3/4 motion-safe:animate-pulse rounded bg-slate-200" />
                <div className="h-4 w-1/2 motion-safe:animate-pulse rounded bg-slate-100" />
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <div className="h-4 w-2/3 motion-safe:animate-pulse rounded bg-slate-100" />
              <div className="h-4 w-1/2 motion-safe:animate-pulse rounded bg-slate-100" />
            </div>
            <div className="mt-4 h-11 motion-safe:animate-pulse rounded-lg bg-slate-100" />
          </div>
        ))}
      </div>
    </div>
  );
}
