import { useCallback, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDeleteDriver, useDriverStats, useDriversPage } from '../hooks/useDrivers';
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
import AssignVehicleDialog from '../components/AssignVehicleDialog';
import { CategoryTag, DriverAvatar, DriverLink, DriverReasonTag, DriverStatusBadge, PermitBadge } from '../components/DriverBadges';
import { DraftsButton } from '../components/DraftsNotice';
import ExportMenu from '../components/ExportMenu';
import {
  AlertIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  EyeIcon,
  MailIcon,
  PencilIcon,
  PhoneIcon,
  PlusIcon,
  ShieldIcon,
  TrashIcon,
  TruckIcon,
  UserPlusIcon,
  UserXIcon,
  UsersIcon,
} from '../components/icons';
import {
  DRIVER_STATUS_OPTIONS,
  DRIVER_STATUS_VALUES,
  PERMIT_CATEGORY_OPTIONS,
  PERMIT_CATEGORY_VALUES,
  PERMIT_FILTER_VALUES,
  DRIVER_STATUS_REASON_LABELS,
  REASON_FILTER_OPTIONS,
  driverFullName,
} from '../utils/driverTypes';
import { assignBlockedHint, assignBlockedReason, canAssignVehicle, canEditDriver, deleteBlockedHint, deleteBlockedReason } from '../utils/driverAccess';
import { formatDate } from '../utils/date';
import { formatPhone, phoneHref } from '../utils/phone';
import { PAGE_SIZES, readPagination, readText } from '../utils/listParams';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
// Huit colonnes et quatre actions : le tableau demande ~1100 px de contenu, soit un écran
// d'au moins 1440 px (menu latéral compris). En dessous, des cartes.
const TABLE_SHOWN = 'hidden min-[1440px]:block';
const CARDS_SHOWN = 'min-[1440px]:hidden';

/**
 * Filtres lus dans l'URL, nettoyés : une URL modifiée à la main ne doit pas
 * provoquer un 400 de l'API (statut inconnu, catégorie inexistante, limite hors bornes…).
 * `permit` (expired, expiring) est posé par les cartes d'indicateurs et l'alerte.
 */
function readFilters(searchParams) {
  const filters = {};
  const status = searchParams.get('status');
  if (DRIVER_STATUS_VALUES.includes(status)) filters.status = status;
  const reason = searchParams.get('status_reason');
  if (REASON_FILTER_OPTIONS.some((option) => option.value === reason)) filters.status_reason = reason;
  const category = searchParams.get('permit_category');
  if (PERMIT_CATEGORY_VALUES.includes(category)) filters.permit_category = category;
  const permit = searchParams.get('permit');
  if (PERMIT_FILTER_VALUES.includes(permit)) filters.permit = permit;
  const search = readText(searchParams.get('search'));
  if (search) filters.search = search;
  return { ...filters, ...readPagination(searchParams) };
}

/** Filtres de l'écran → paramètres de GET /drivers (permit → permit_status). */
function toQuery({ permit, ...filters }) {
  return permit ? { ...filters, permit_status: permit } : filters;
}

const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;
const share = (count, total) => (total > 0 ? `${Math.round((count / total) * 100)} % des chauffeurs` : undefined);

/** Motifs les plus fréquents des chauffeurs hors service : « Permis expiré : 2 · Congé : 1 ». */
function reasonsHint(byReason = {}) {
  const top = Object.entries(byReason)
    .filter(([, count]) => count > 0)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 2)
    .map(([reason, count]) => `${DRIVER_STATUS_REASON_LABELS[reason] ?? reason} : ${count}`);
  return top.length > 0 ? top.join(' · ') : 'Tous en service';
}

export default function Drivers() {
  const navigate = useNavigate();
  const location = useLocation();
  // La fiche ramène à cette liste, filtres et page compris.
  const linkState = { from: `${location.pathname}${location.search}` };
  // Formulaires ouverts d'ici : « Annuler » y ramène, filtres compris.
  const here = useHereAsReturn();
  const formState = { ...linkState, returnTo: here };
  // Actions affichées selon les droits ; le serveur refuse de toute façon (403).
  const { can } = useAuth();
  const canCreate = can('drivers:create');
  const canEdit = canEditDriver(can);
  const canAssign = canAssignVehicle(can);
  const canDelete = can('drivers:delete');
  const { showToast } = useToast();
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState(null);
  const [assignTarget, setAssignTarget] = useState(null);

  const { filters, updateParams, handleFilterChange, resetFilters } = useListParams(readFilters);
  const hasFilters = Object.keys(filters).some((key) => key !== 'page' && key !== 'limit');

  const { data, isLoading, isFetching, isError, error, refetch } = useDriversPage(toQuery(filters));
  const stats = useDriverStats();
  const deleteDriver = useDeleteDriver();

  const drivers = data?.drivers ?? [];
  const pagination = data?.pagination ?? { page: filters.page, limit: filters.limit, total: 0 };
  usePageClamp({ data, isFetching, total: pagination.total, limit: pagination.limit, page: filters.page, updateParams });

  const filterFields = [
    { key: 'search', label: 'Recherche', type: 'text', placeholder: 'Nom, prénom, permis, téléphone…', primary: true, grow: true },
    { key: 'status', label: 'Statut', type: 'select', options: DRIVER_STATUS_OPTIONS, placeholder: 'Tous les statuts' },
    { key: 'status_reason', label: 'Motif', type: 'select', options: REASON_FILTER_OPTIONS, placeholder: 'Tous les motifs' },
    { key: 'permit_category', label: 'Catégorie', type: 'select', options: PERMIT_CATEGORY_OPTIONS, placeholder: 'Toutes les catégories' },
  ];

  // Indicateurs : l'effectif entier (pas la page filtrée) ; un clic filtre la liste, qui compte exactement
  // ce que la carte annonce. Statut réel : un permis échu met hors service, il n'a donc pas de statut à
  // poser ; les permis bientôt échus ne concernent que les chauffeurs en service (« Actif » est posé).
  const kpi = stats.data;
  const kpiLoading = stats.isLoading;
  const kpiValue = (value) => (stats.isError ? '—' : (value ?? 0));
  const togglePermit = (permit) =>
    filters.permit === permit
      ? updateParams({ permit: '', page: 1 })
      : updateParams({ status: permit === 'expiring' ? 'actif' : '', status_reason: '', permit, page: 1 });
  const toggleStatus = (status) =>
    updateParams({ status: filters.status === status && !filters.permit && !filters.status_reason ? '' : status, status_reason: '', permit: '', page: 1 });
  const expiredCount = kpi?.expired_permits ?? 0;

  function openDeleteDialog(driver) {
    setDeleteError(null);
    setDeleteTarget(driver);
  }

  const closeDeleteDialog = useCallback(() => {
    setDeleteTarget(null);
    setDeleteError(null);
  }, []);

  function handleDeleteConfirm() {
    if (!deleteTarget) return;
    const { id } = deleteTarget;
    const name = driverFullName(deleteTarget);
    setDeleteError(null);
    deleteDriver.mutate(id, {
      onSuccess: () => {
        setDeleteTarget(null);
        showToast(`Chauffeur « ${name} » supprimé.`);
      },
      onError: (err) => setDeleteError(err.message || 'Suppression impossible.'),
    });
  }

  const openCreate = () => navigate('/drivers/new', { state: { returnTo: here } });
  const cardProps = { linkState, formState, canEdit, canAssign, canDelete, onAssign: setAssignTarget, onDelete: openDeleteDialog };

  const columns = [
    {
      key: 'name',
      label: 'Chauffeur',
      render: (driver) => (
        <div className="flex min-w-0 items-center gap-3">
          <DriverAvatar driver={driver} size="sm" />
          <div className="min-w-0">
            <DriverLink driver={driver} state={linkState} className="max-w-48 truncate" />
            <p className="flex items-center gap-1 text-xs text-slate-500">
              <TruckIcon className="h-3.5 w-3.5 shrink-0" />
              {driver.vehicle ? <span className="font-mono">{driver.vehicle.plate_number}</span> : 'Sans véhicule'}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'phone',
      label: 'Téléphone',
      render: (driver) =>
        driver.phone ? (
          <span className="whitespace-nowrap tabular-nums text-slate-700">{formatPhone(driver.phone)}</span>
        ) : (
          <span className="text-slate-500">—</span>
        ),
    },
    {
      key: 'email',
      label: 'E-mail',
      render: (driver) =>
        driver.email ? (
          <span className="block max-w-48 truncate text-slate-700" title={driver.email}>
            {driver.email}
          </span>
        ) : (
          <span className="text-slate-500">—</span>
        ),
    },
    {
      key: 'permit_number',
      label: 'N° permis',
      render: (driver) =>
        driver.permit_number ? (
          <span className="whitespace-nowrap font-mono text-slate-800">{driver.permit_number}</span>
        ) : (
          <span className="text-slate-500">Non renseigné</span>
        ),
    },
    { key: 'permit_category', label: 'Catégorie', render: (driver) => <CategoryTag category={driver.permit_category} /> },
    {
      key: 'permit_expiry',
      label: 'Expiration',
      render: (driver) => (
        <div className="flex flex-col items-start gap-1">
          {driver.permit_expiry && <span className="whitespace-nowrap text-xs tabular-nums text-slate-600">{formatDate(driver.permit_expiry)}</span>}
          <PermitBadge expiry={driver.permit_expiry} />
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Statut',
      render: (driver) => (
        <div className="flex flex-col items-start gap-1">
          <DriverStatusBadge status={driver.status} />
          <DriverReasonTag driver={driver} />
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (driver) => {
        const name = driverFullName(driver);
        const assignBlocked = !driver.vehicle && assignBlockedReason(driver);
        return (
          <div className="-ml-2 flex items-center gap-1">
            <IconAction to={`/drivers/${driver.id}`} state={linkState} tone="view" label={`Voir ${name}`} title="Voir">
              <EyeIcon className="h-4 w-4" />
            </IconAction>
            {canEdit && (
              <IconAction to={`/drivers/${driver.id}/edit`} state={formState} tone="edit" label={`Modifier ${name}`} title="Modifier">
                <PencilIcon className="h-4 w-4" />
              </IconAction>
            )}
            {canAssign && (
              <IconAction
                tone="assign"
                onClick={() => setAssignTarget(driver)}
                label={`Véhicule de ${name}`}
                title={driver.vehicle ? 'Retirer le véhicule' : 'Affecter un véhicule'}
                disabledReason={assignBlocked ? assignBlockedHint(driver) : undefined}
              >
                <UserPlusIcon className="h-4 w-4" />
              </IconAction>
            )}
            {canDelete && (
              <IconAction
                onClick={() => openDeleteDialog(driver)}
                label={`Supprimer ${name}`}
                title="Supprimer"
                disabledReason={deleteBlockedHint(driver)}
                tone="danger"
              >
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
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Chauffeurs</h1>
          <p className="mt-1 text-sm text-slate-500" aria-live="polite">
            {isLoading ? (
              <span className="inline-block h-4 w-24 rounded bg-slate-200 align-middle motion-safe:animate-pulse" aria-hidden="true" />
            ) : (
              <>
                <span className="font-medium tabular-nums text-slate-700">{plural(pagination.total, 'chauffeur')}</span>
                <span className="hidden sm:inline"> · permis, échéances et affectations aux véhicules</span>
              </>
            )}
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          {/* Export : pour tout compte qui lit le module ; le serveur revérifie le droit. */}
          <ExportMenu module="drivers" filters={toQuery(filters)} empty={data?.pagination?.total === 0} />
          {canCreate && (
            <>
              <DraftsButton resource="drivers" />
              <button
                type="button"
                onClick={openCreate}
                className={`inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 active:bg-slate-950 sm:w-auto ${FOCUS_RING}`}
              >
                <PlusIcon className="h-4 w-4" />
                Nouveau chauffeur
              </button>
            </>
          )}
        </div>
      </header>

      {expiredCount > 0 && (
        <div
          role="alert"
          className="mt-4 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700" aria-hidden="true">
              <AlertIcon className="h-4 w-4" />
            </span>
            <p className="text-sm text-red-900">
              <span className="font-semibold">{plural(expiredCount, 'permis expiré')}</span> :{' '}
              {expiredCount > 1 ? 'ces chauffeurs sont hors service' : 'ce chauffeur est hors service'} automatiquement jusqu&apos;au
              renouvellement de {expiredCount > 1 ? 'leur' : 'son'} permis.
            </p>
          </div>
          <button
            type="button"
            onClick={() => togglePermit('expired')}
            aria-pressed={filters.permit === 'expired'}
            className="min-h-11 shrink-0 cursor-pointer rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-800 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-1"
          >
            {filters.permit === 'expired' ? 'Afficher tous les chauffeurs' : 'Afficher ces chauffeurs'}
          </button>
        </div>
      )}

      <section aria-label="Indicateurs des chauffeurs" className="mt-6">
        {/* Mobile : le total sur toute la largeur, puis deux par deux ; tablette : le total puis quatre. */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5 [&>*:first-child]:col-span-2 sm:[&>*:first-child]:col-span-4 lg:[&>*:first-child]:col-span-1">
          <StatCard
            variant="kpi"
            label="Total chauffeurs"
            value={kpiValue(kpi?.total)}
            hint={kpi ? `${kpi.with_vehicle} avec véhicule` : undefined}
            icon={<UsersIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="slate"
            loading={kpiLoading}
            active={!filters.status && !filters.permit && !filters.status_reason}
            onClick={() => updateParams({ status: '', status_reason: '', permit: '', page: 1 })}
          />
          <StatCard
            variant="kpi"
            label="Actifs"
            value={kpiValue(kpi?.active)}
            hint={kpi ? share(kpi.active, kpi.total) : undefined}
            icon={<CheckCircleIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="emerald"
            loading={kpiLoading}
            active={filters.status === 'actif' && !filters.permit && !filters.status_reason}
            onClick={() => toggleStatus('actif')}
          />
          <StatCard
            variant="kpi"
            label="Inactifs"
            value={kpiValue(kpi?.inactive)}
            hint={kpi ? reasonsHint(kpi.by_reason) : undefined}
            icon={<UserXIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="slate"
            loading={kpiLoading}
            active={filters.status === 'inactif' && !filters.permit && !filters.status_reason}
            onClick={() => toggleStatus('inactif')}
          />
          <StatCard
            variant="kpi"
            label="Permis expirés"
            value={kpiValue(kpi?.expired_permits)}
            hint={kpi ? (expiredCount > 0 ? 'À renouveler en urgence' : 'Aucun permis échu') : undefined}
            icon={<AlertIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="red"
            loading={kpiLoading}
            active={filters.permit === 'expired'}
            onClick={() => togglePermit('expired')}
          />
          <StatCard
            variant="kpi"
            label="Expirent sous 30 j"
            value={kpiValue(kpi?.expiring_permits)}
            hint={kpi ? 'Chauffeurs actifs' : undefined}
            icon={<ClockIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="amber"
            loading={kpiLoading}
            active={filters.permit === 'expiring'}
            onClick={() => togglePermit('expiring')}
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

      <section aria-label="Liste des chauffeurs" className="mt-4">
        {isError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
            <p className="text-sm text-red-700">{error?.message || 'Impossible de charger les chauffeurs.'}</p>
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
        ) : drivers.length === 0 ? (
          <EmptyState
            title="Aucun chauffeur trouvé"
            hasFilters={hasFilters}
            filteredMessage="Aucun chauffeur ne correspond à ces filtres. Essayez un autre nom, un autre statut ou une autre catégorie."
            emptyMessage="Enregistrez votre premier chauffeur : identité, permis et échéance."
            readOnlyMessage="Aucun chauffeur n'est encore enregistré."
            createLabel="Créer un chauffeur"
            icon={<UsersIcon className="h-6 w-6" />}
            onReset={resetFilters}
            onCreate={canCreate ? openCreate : undefined}
          />
        ) : (
          <div data-testid="drivers-results" aria-busy={isFetching} className="relative">
            {/* Changement de page ou de filtre : l'ancienne liste reste lisible, atténuée. */}
            {isFetching && (
              <div className="absolute inset-x-0 -top-2 h-0.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                <div className="h-full w-1/3 rounded-full bg-slate-600 motion-safe:animate-pulse" />
              </div>
            )}
            <div className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : 'opacity-100'}`}>
              {/* Grand écran (≥ 1440 px) : tableau */}
              <div className={`${TABLE_SHOWN} overflow-hidden rounded-xl shadow-sm`}>
                <Table columns={columns} data={drivers} emptyMessage="Aucun chauffeur trouvé." />
              </div>

              {/* Mobile, tablette et portable : cartes */}
              <ul aria-label="Chauffeurs" className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 ${CARDS_SHOWN}`}>
                {drivers.map((driver) => (
                  <li key={driver.id}>
                    <DriverCard driver={driver} {...cardProps} />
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
        title="Supprimer ce chauffeur ?"
        message={
          deleteTarget
            ? `Le chauffeur « ${driverFullName(deleteTarget)} » sera retiré de la liste.${
                deleteTarget.permit_number ? ` Son numéro de permis ${deleteTarget.permit_number} pourra être réutilisé.` : ''
              }`
            : ''
        }
        confirmLabel="Supprimer"
        loading={deleteDriver.isPending}
        error={deleteError}
        onConfirm={handleDeleteConfirm}
        onCancel={closeDeleteDialog}
      />

      <AssignVehicleDialog open={Boolean(assignTarget)} driver={assignTarget} onClose={() => setAssignTarget(null)} />
    </div>
  );
}

function DriverCard({ driver, linkState, formState, canEdit, canAssign, canDelete, onAssign, onDelete }) {
  const name = driverFullName(driver);
  // Carte compacte : une suppression impossible n'est pas proposée (la fiche et l'infobulle du
  // tableau en donnent la raison), comme dans la liste des véhicules.
  const deletable = canDelete && !deleteBlockedReason(driver);
  // Un chauffeur hors service sans véhicule ne peut rien recevoir : l'action n'est pas proposée.
  const assignable = canAssign && (driver.vehicle || !assignBlockedReason(driver));

  return (
    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md">
      <div className="flex items-start gap-3">
        <DriverAvatar driver={driver} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <DriverLink driver={driver} state={linkState} className="min-h-11 break-words sm:min-h-6" />
            <DriverStatusBadge status={driver.status} />
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <DriverReasonTag driver={driver} />
            {driver.permit_category && <CategoryTag category={driver.permit_category} />}
            <PermitBadge expiry={driver.permit_expiry} />
          </div>
        </div>
      </div>

      <dl className="mt-4 flex-1 space-y-2 text-sm">
        <CardRow icon={<PhoneIcon className="h-4 w-4" />} label="Téléphone">
          {driver.phone ? (
            <a
              href={phoneHref(driver.phone)}
              className={`-my-2.5 inline-flex min-h-11 items-center rounded tabular-nums text-slate-700 hover:text-slate-900 hover:underline sm:my-0 sm:min-h-6 ${FOCUS_RING}`}
            >
              {formatPhone(driver.phone)}
            </a>
          ) : (
            <span className="text-slate-500">Téléphone non renseigné</span>
          )}
        </CardRow>
        {driver.email && (
          <CardRow icon={<MailIcon className="h-4 w-4" />} label="E-mail">
            <a href={`mailto:${driver.email}`} className={`break-all rounded text-slate-700 hover:text-slate-900 hover:underline ${FOCUS_RING}`}>
              {driver.email}
            </a>
          </CardRow>
        )}
        <CardRow icon={<ShieldIcon className="h-4 w-4" />} label="Permis">
          {driver.permit_number ? <span className="font-mono text-slate-800">{driver.permit_number}</span> : <span className="text-slate-500">Permis non renseigné</span>}
        </CardRow>
        {driver.permit_expiry && (
          <CardRow icon={<CalendarIcon className="h-4 w-4" />} label="Expiration du permis">
            <span className="tabular-nums text-slate-700">Expire le {formatDate(driver.permit_expiry)}</span>
          </CardRow>
        )}
        <CardRow icon={<TruckIcon className="h-4 w-4" />} label="Véhicule">
          {driver.vehicle ? <span className="font-mono text-slate-800">{driver.vehicle.plate_number}</span> : <span className="text-slate-500">Sans véhicule</span>}
        </CardRow>
      </dl>

      {/* Très petit écran : quatre icônes sur une ligne ; sinon deux colonnes (dernière pleine largeur si impair). */}
      <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3 min-[375px]:grid min-[375px]:grid-cols-2 min-[375px]:[&>*:last-child:nth-child(odd)]:col-span-2">
        <CardAction to={`/drivers/${driver.id}`} state={linkState} tone="view" label={`Voir ${name}`} text="Voir" icon={<EyeIcon className="h-4 w-4" />} />
        {canEdit && (
          <CardAction
            to={`/drivers/${driver.id}/edit`}
            state={formState}
            tone="edit"
            label={`Modifier ${name}`}
            text="Modifier"
            icon={<PencilIcon className="h-4 w-4" />}
          />
        )}
        {assignable && (
          <CardAction
            onClick={() => onAssign(driver)}
            tone="assign"
            label={`Véhicule de ${name}`}
            text="Véhicule"
            icon={<UserPlusIcon className="h-4 w-4" />}
          />
        )}
        {deletable && (
          <CardAction onClick={() => onDelete(driver)} tone="danger" label={`Supprimer ${name}`} text="Supprimer" icon={<TrashIcon className="h-4 w-4" />} />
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
    <div role="status" aria-busy="true" aria-label="Chargement des chauffeurs">
      <span className="sr-only">Chargement des chauffeurs…</span>
      <div className={`${TABLE_SHOWN} overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm`} aria-hidden="true">
        <div className="h-11 border-b border-slate-200 bg-slate-50" />
        {rows.map((row) => (
          <div key={row} className="flex items-center gap-6 border-b border-slate-100 px-4 py-3 last:border-0">
            <div className="flex w-44 items-center gap-3">
              <div className="h-9 w-9 rounded-full bg-slate-200 motion-safe:animate-pulse" />
              <div className="space-y-1.5">
                <div className={`h-4 w-24 ${bar}`} />
                <div className="h-3 w-16 rounded bg-slate-100 motion-safe:animate-pulse" />
              </div>
            </div>
            <div className={`h-4 w-28 ${bar}`} />
            <div className={`h-4 w-36 ${bar}`} />
            <div className={`h-4 w-24 ${bar}`} />
            <div className="h-5 w-12 rounded-md bg-slate-100 motion-safe:animate-pulse" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3 w-16 rounded bg-slate-100 motion-safe:animate-pulse" />
              <div className="h-6 w-20 rounded-full bg-slate-100 motion-safe:animate-pulse" />
            </div>
            <div className="h-6 w-16 rounded-full bg-slate-100 motion-safe:animate-pulse" />
            <div className="h-8 w-36 rounded bg-slate-100 motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
      <div className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 ${CARDS_SHOWN}`} aria-hidden="true">
        {rows.map((row) => (
          <div key={row} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-slate-200 motion-safe:animate-pulse" />
              <div className="flex-1 space-y-2">
                <div className={`h-4 w-3/4 ${bar}`} />
                <div className="h-5 w-1/2 rounded bg-slate-100 motion-safe:animate-pulse" />
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <div className="h-4 w-2/3 rounded bg-slate-100 motion-safe:animate-pulse" />
              <div className="h-4 w-1/2 rounded bg-slate-100 motion-safe:animate-pulse" />
              <div className="h-4 w-3/5 rounded bg-slate-100 motion-safe:animate-pulse" />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="h-11 rounded-lg bg-slate-100 motion-safe:animate-pulse" />
              <div className="h-11 rounded-lg bg-slate-100 motion-safe:animate-pulse" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
