import { useCallback, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDeleteVehicle, useVehicleStats, useVehicles } from '../hooks/useVehicles';
import { driverName, useDrivers } from '../hooks/useDrivers';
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
import AssignDriverDialog from '../components/AssignDriverDialog';
import { PlateLink, TrailerPlate, VehicleStatusBadge, VehicleTypeBadge } from '../components/VehicleBadges';
import { DraftsButton } from '../components/DraftsNotice';
import {
  AlertIcon,
  CheckCircleIcon,
  EyeIcon,
  GaugeIcon,
  PencilIcon,
  PhoneIcon,
  PlusIcon,
  RouteIcon,
  TrashIcon,
  TruckIcon,
  UserIcon,
  UserPlusIcon,
  WrenchIcon,
} from '../components/icons';
import {
  LEGACY_TRAILER_OPTION,
  LEGACY_TRAILER_TYPE,
  VEHICLE_STATUS_VALUES,
  VEHICLE_TYPE_OPTIONS,
  VEHICLE_TYPE_VALUES,
  formatMileage,
  vehicleLabel,
  vehicleTypeText,
} from '../utils/vehicleTypes';
import { canAssignDriver, canEditVehicle, deleteBlockedHint, deleteBlockedReason } from '../utils/vehicleAccess';
import { formatPhone, phoneHref } from '../utils/phone';
import { PAGE_SIZES, readId, readPagination, readText } from '../utils/listParams';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
// Huit colonnes et quatre actions : le tableau demande ~1100 px de contenu, soit un écran
// d'au moins 1440 px (menu latéral compris). En dessous, des cartes.
const TABLE_SHOWN = 'hidden min-[1440px]:block';
const CARDS_SHOWN = 'min-[1440px]:hidden';

// Filtre « Affectation » de l'écran → has_driver de l'API.
const ASSIGNMENT_OPTIONS = [
  { value: 'avec', label: 'Avec chauffeur' },
  { value: 'sans', label: 'Sans chauffeur' },
];
const ASSIGNMENT_VALUES = ASSIGNMENT_OPTIONS.map((option) => option.value);

/**
 * Filtres lus dans l'URL, nettoyés : une URL modifiée à la main ne doit pas
 * provoquer un 400 de l'API (type inconnu, id non numérique, limite hors bornes…).
 */
function readFilters(searchParams) {
  const filters = {};
  const status = searchParams.get('status');
  if (VEHICLE_STATUS_VALUES.includes(status)) filters.status = status;
  // L'ancien type « remorque » reste filtrable : ces véhicules sont à rattacher à leur tracteur.
  const type = searchParams.get('type');
  if (VEHICLE_TYPE_VALUES.includes(type) || type === LEGACY_TRAILER_TYPE) filters.type = type;
  const driverId = readId(searchParams.get('driver_id'));
  if (driverId) filters.driver_id = driverId;
  const assignment = searchParams.get('affectation');
  if (ASSIGNMENT_VALUES.includes(assignment)) filters.affectation = assignment;
  const search = readText(searchParams.get('search'));
  if (search) filters.search = search;
  return { ...filters, ...readPagination(searchParams) };
}

/** Filtres de l'écran → paramètres de GET /vehicles (affectation → has_driver). */
function toQuery({ affectation, ...filters }) {
  return affectation ? { ...filters, has_driver: affectation === 'avec' } : filters;
}

const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;
const share = (count, total) => (total > 0 ? `${Math.round((count / total) * 100)} % de la flotte` : undefined);

function missionsLabel(count) {
  if (!count) return 'Aucune mission';
  return plural(count, 'mission');
}

export default function Vehicles() {
  const navigate = useNavigate();
  const location = useLocation();
  // La fiche ramène à cette liste, filtres et page compris.
  const linkState = { from: `${location.pathname}${location.search}` };
  // Formulaires ouverts d'ici : « Annuler » y ramène, filtres compris.
  const here = useHereAsReturn();
  const formState = { ...linkState, returnTo: here };
  // Actions affichées selon les droits ; le serveur refuse de toute façon (403).
  const { can } = useAuth();
  const canCreate = can('vehicles:create');
  const canEdit = canEditVehicle(can);
  const canAssign = canAssignDriver(can);
  const canDelete = can('vehicles:delete');
  const { showToast } = useToast();
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState(null);
  const [assignTarget, setAssignTarget] = useState(null);

  const { filters, updateParams, handleFilterChange, resetFilters } = useListParams(readFilters);
  const hasFilters = Object.keys(filters).some((key) => key !== 'page' && key !== 'limit');

  const { data, isLoading, isFetching, isError, error, refetch } = useVehicles(toQuery(filters));
  const stats = useVehicleStats();
  const drivers = useDrivers();
  const deleteVehicle = useDeleteVehicle();

  const vehicles = data?.vehicles ?? [];
  const pagination = data?.pagination ?? { page: filters.page, limit: filters.limit, total: 0 };
  usePageClamp({ data, isFetching, total: pagination.total, limit: pagination.limit, page: filters.page, updateParams });

  const driverOptions = (drivers.data ?? []).map((driver) => ({
    value: String(driver.id),
    label: driverName(driver),
    hint: driver.vehicle_plate ? `Conduit ${driver.vehicle_plate}` : 'Sans véhicule',
  }));
  const chosenDriver = filters.driver_id ? (drivers.data ?? []).find((driver) => String(driver.id) === filters.driver_id) : null;

  // Anciennes remorques encore présentes : proposées au filtre et signalées au-dessus de la liste.
  const legacyTrailers = stats.data?.by_type?.[LEGACY_TRAILER_TYPE] ?? 0;
  const typeOptions = legacyTrailers > 0 || filters.type === LEGACY_TRAILER_TYPE ? [...VEHICLE_TYPE_OPTIONS, LEGACY_TRAILER_OPTION] : VEHICLE_TYPE_OPTIONS;

  const filterFields = [
    { key: 'search', label: 'Recherche', type: 'text', placeholder: 'Plaque, semi-remorque, marque, chauffeur…', primary: true, grow: true },
    { key: 'type', label: 'Type', type: 'select', options: typeOptions, placeholder: 'Tous les types' },
    {
      key: 'driver_id',
      label: 'Chauffeur',
      type: 'combobox',
      options: driverOptions,
      loading: drivers.isLoading,
      // Le libellé arrive avec la liste des chauffeurs ; en attendant, son numéro.
      selectedLabel: chosenDriver ? driverName(chosenDriver) : filters.driver_id ? `Chauffeur #${filters.driver_id}` : null,
      placeholder: 'Tous les chauffeurs',
    },
    { key: 'affectation', label: 'Affectation', type: 'select', options: ASSIGNMENT_OPTIONS, placeholder: 'Toutes' },
  ];

  // Indicateurs : la flotte entière (pas la page filtrée) ; un clic filtre la liste par statut.
  const kpi = stats.data;
  const kpiLoading = stats.isLoading;
  const kpiValue = (value) => (stats.isError ? '—' : (value ?? 0));
  const toggleStatus = (status) => handleFilterChange('status', filters.status === status ? '' : status);

  function openDeleteDialog(vehicle) {
    setDeleteError(null);
    setDeleteTarget(vehicle);
  }

  const closeDeleteDialog = useCallback(() => {
    setDeleteTarget(null);
    setDeleteError(null);
  }, []);

  function handleDeleteConfirm() {
    if (!deleteTarget) return;
    const { id, plate_number: plate } = deleteTarget;
    setDeleteError(null);
    deleteVehicle.mutate(id, {
      onSuccess: () => {
        setDeleteTarget(null);
        showToast(`Véhicule « ${plate} » supprimé.`);
      },
      onError: (err) => setDeleteError(err.message || 'Suppression impossible.'),
    });
  }

  const openCreate = () => navigate('/vehicles/new', { state: { returnTo: here } });
  const cardProps = { linkState, formState, canEdit, canAssign, canDelete, onAssign: setAssignTarget, onDelete: openDeleteDialog };

  const columns = [
    {
      key: 'plate_number',
      label: 'Immatriculation',
      render: (vehicle) => (
        <div className="min-w-0">
          <PlateLink vehicle={vehicle} state={linkState} />
          <TrailerPlate vehicle={vehicle} />
          <p className="text-xs text-slate-500">{missionsLabel(vehicle.missions_count)}</p>
        </div>
      ),
    },
    { key: 'type', label: 'Type', render: (vehicle) => <VehicleTypeBadge type={vehicle.type} wrap /> },
    {
      key: 'model',
      label: 'Véhicule',
      // Marque et modèle, puis année et kilométrage : une colonne au lieu de trois (le tableau
      // tient dans un écran de 1440 px, menu compris).
      render: (vehicle) => {
        const label = vehicleLabel(vehicle);
        const specs = [vehicle.year, formatMileage(vehicle.mileage)].filter(Boolean).join(' · ');
        if (!label && !specs) return <span className="text-slate-500">Non renseignés</span>;
        return (
          <div className="min-w-0">
            {label ? (
              <span className="block max-w-40 truncate text-slate-700" title={label}>
                {label}
              </span>
            ) : (
              <span className="block text-slate-500">Marque non renseignée</span>
            )}
            {specs && <span className="block text-xs tabular-nums text-slate-500">{specs}</span>}
          </div>
        );
      },
    },
    { key: 'driver', label: 'Chauffeur', render: (vehicle) => <DriverSummary driver={vehicle.driver} /> },
    { key: 'status', label: 'Statut', render: (vehicle) => <VehicleStatusBadge status={vehicle.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      render: (vehicle) => {
        const plate = vehicle.plate_number;
        return (
          <div className="-ml-2 flex items-center gap-1">
            <IconAction to={`/vehicles/${vehicle.id}`} state={linkState} tone="view" label={`Voir ${plate}`} title="Voir">
              <EyeIcon className="h-4 w-4" />
            </IconAction>
            {canEdit && (
              <IconAction to={`/vehicles/${vehicle.id}/edit`} state={formState} tone="edit" label={`Modifier ${plate}`} title="Modifier">
                <PencilIcon className="h-4 w-4" />
              </IconAction>
            )}
            {canAssign && (
              <IconAction
                tone="assign"
                onClick={() => setAssignTarget(vehicle)}
                label={`Chauffeur de ${plate}`}
                title={vehicle.driver ? 'Changer de chauffeur' : 'Affecter un chauffeur'}
              >
                <UserPlusIcon className="h-4 w-4" />
              </IconAction>
            )}
            {canDelete && (
              <IconAction
                onClick={() => openDeleteDialog(vehicle)}
                label={`Supprimer ${plate}`}
                title="Supprimer"
                disabledReason={deleteBlockedHint(vehicle)}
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
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Véhicules</h1>
          <p className="mt-1 text-sm text-slate-500" aria-live="polite">
            {isLoading ? (
              <span className="inline-block h-4 w-24 rounded bg-slate-200 align-middle motion-safe:animate-pulse" aria-hidden="true" />
            ) : (
              <>
                <span className="font-medium tabular-nums text-slate-700">{plural(pagination.total, 'véhicule')}</span>
                <span className="hidden sm:inline"> · tracteurs + semi-remorques et camions porteurs de la flotte</span>
              </>
            )}
          </p>
        </div>
        {canCreate && (
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <DraftsButton resource="vehicles" />
            <button
              type="button"
              onClick={openCreate}
              className={`inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 active:bg-slate-950 sm:w-auto ${FOCUS_RING}`}
            >
              <PlusIcon className="h-4 w-4" />
              Nouveau véhicule
            </button>
          </div>
        )}
      </header>

      <section aria-label="Indicateurs de la flotte" className="mt-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            variant="kpi"
            label="Total véhicules"
            value={kpiValue(kpi?.total)}
            hint={kpi ? `${kpi.with_driver} avec chauffeur` : undefined}
            icon={<TruckIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="slate"
            loading={kpiLoading}
            active={!filters.status}
            onClick={() => handleFilterChange('status', '')}
          />
          <StatCard
            variant="kpi"
            label="Disponibles"
            value={kpiValue(kpi?.available)}
            hint={kpi ? share(kpi.available, kpi.total) : undefined}
            icon={<CheckCircleIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="emerald"
            loading={kpiLoading}
            active={filters.status === 'disponible'}
            onClick={() => toggleStatus('disponible')}
          />
          <StatCard
            variant="kpi"
            label="En mission"
            value={kpiValue(kpi?.in_mission)}
            hint={kpi ? share(kpi.in_mission, kpi.total) : undefined}
            icon={<RouteIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="blue"
            loading={kpiLoading}
            active={filters.status === 'en_mission'}
            onClick={() => toggleStatus('en_mission')}
          />
          <StatCard
            variant="kpi"
            label="En maintenance"
            value={kpiValue(kpi?.in_maintenance)}
            hint={kpi ? share(kpi.in_maintenance, kpi.total) : undefined}
            icon={<WrenchIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="amber"
            loading={kpiLoading}
            active={filters.status === 'maintenance'}
            onClick={() => toggleStatus('maintenance')}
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

      {legacyTrailers > 0 && canEdit && filters.type !== LEGACY_TRAILER_TYPE && (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-start gap-2 text-amber-900">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>
              {legacyTrailers > 1
                ? `${legacyTrailers} remorques de l’ancien type sont à rattacher au tracteur qui les tire`
                : 'Une remorque de l’ancien type est à rattacher au tracteur qui la tire'}{' '}
              : une remorque seule ne part plus en mission.
            </span>
          </p>
          <button
            type="button"
            onClick={() => handleFilterChange('type', LEGACY_TRAILER_TYPE)}
            className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-amber-300 bg-white px-3 text-sm font-medium text-amber-900 transition hover:bg-amber-100 sm:min-h-9 ${FOCUS_RING}`}
          >
            {legacyTrailers > 1 ? 'Les afficher' : 'L’afficher'}
          </button>
        </div>
      )}

      <div className="mt-4">
        <FilterBar collapsible fields={filterFields} filters={filters} onFilterChange={handleFilterChange} onReset={resetFilters} />
      </div>

      <section aria-label="Liste des véhicules" className="mt-4">
        {isError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
            <p className="text-sm text-red-700">{error?.message || 'Impossible de charger les véhicules.'}</p>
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
        ) : vehicles.length === 0 ? (
          <EmptyState
            title="Aucun véhicule trouvé"
            hasFilters={hasFilters}
            filteredMessage="Aucun véhicule ne correspond à ces filtres. Essayez une autre plaque, un autre statut ou un autre chauffeur."
            emptyMessage="Enregistrez votre premier véhicule : tracteur, remorque ou camion."
            readOnlyMessage="Aucun véhicule n'est encore enregistré."
            createLabel="Créer un véhicule"
            icon={<TruckIcon className="h-6 w-6" />}
            onReset={resetFilters}
            onCreate={canCreate ? openCreate : undefined}
          />
        ) : (
          <div data-testid="vehicles-results" aria-busy={isFetching} className="relative">
            {/* Changement de page ou de filtre : l'ancienne liste reste lisible, atténuée. */}
            {isFetching && (
              <div className="absolute inset-x-0 -top-2 h-0.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                <div className="h-full w-1/3 rounded-full bg-slate-600 motion-safe:animate-pulse" />
              </div>
            )}
            <div className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : 'opacity-100'}`}>
              {/* Grand écran (≥ 1440 px) : tableau */}
              <div className={`${TABLE_SHOWN} overflow-hidden rounded-xl shadow-sm`}>
                <Table columns={columns} data={vehicles} emptyMessage="Aucun véhicule trouvé." />
              </div>

              {/* Mobile, tablette et portable : cartes */}
              <ul aria-label="Véhicules" className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 ${CARDS_SHOWN}`}>
                {vehicles.map((vehicle) => (
                  <li key={vehicle.id}>
                    <VehicleCard vehicle={vehicle} {...cardProps} />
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
        title="Supprimer ce véhicule ?"
        message={
          deleteTarget
            ? `Le véhicule « ${deleteTarget.plate_number} » (${vehicleTypeText(deleteTarget.type)}) sera retiré de la flotte${
                deleteTarget.driver ? ` et ${deleteTarget.driver.full_name} sera libéré` : ''
              }. Sa plaque pourra être réutilisée.`
            : ''
        }
        confirmLabel="Supprimer"
        loading={deleteVehicle.isPending}
        error={deleteError}
        onConfirm={handleDeleteConfirm}
        onCancel={closeDeleteDialog}
      />

      <AssignDriverDialog open={Boolean(assignTarget)} vehicle={assignTarget} onClose={() => setAssignTarget(null)} />
    </div>
  );
}

/** Chauffeur d'une ligne : nom et téléphone complet (jamais tronqué), ou « Sans chauffeur ». */
function DriverSummary({ driver, callable = false }) {
  if (!driver) return <span className="text-slate-500">Sans chauffeur</span>;
  return (
    <div className="min-w-0">
      <p className="max-w-44 truncate font-medium text-slate-800" title={driver.full_name}>
        {driver.full_name}
      </p>
      {driver.phone &&
        (callable ? (
          <a
            href={phoneHref(driver.phone)}
            className={`-my-2.5 inline-flex min-h-11 items-center gap-1.5 rounded text-sm tabular-nums text-slate-600 hover:text-slate-900 hover:underline sm:my-0 sm:min-h-6 ${FOCUS_RING}`}
          >
            <PhoneIcon className="h-3.5 w-3.5" />
            {formatPhone(driver.phone)}
          </a>
        ) : (
          <p className="whitespace-nowrap text-xs tabular-nums text-slate-500">{formatPhone(driver.phone)}</p>
        ))}
    </div>
  );
}

function VehicleCard({ vehicle, linkState, formState, canEdit, canAssign, canDelete, onAssign, onDelete }) {
  const plate = vehicle.plate_number;
  const label = vehicleLabel(vehicle);
  // Carte compacte : une suppression impossible n'est pas proposée (la fiche et l'infobulle du
  // tableau en donnent la raison), comme dans la liste des conteneurs.
  const deletable = canDelete && !deleteBlockedReason(vehicle);
  const mileage = formatMileage(vehicle.mileage);
  const specs = [mileage, vehicle.year ? `mise en circulation ${vehicle.year}` : null].filter(Boolean).join(' · ');

  return (
    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md">
      <div className="flex items-start gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-slate-100 to-slate-200 text-slate-600 ring-1 ring-inset ring-slate-300/60"
          aria-hidden="true"
        >
          <TruckIcon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <PlateLink vehicle={vehicle} state={linkState} className="min-h-11 break-all sm:min-h-6" />
            <VehicleStatusBadge status={vehicle.status} />
          </div>
          <TrailerPlate vehicle={vehicle} className="text-sm" />
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <VehicleTypeBadge type={vehicle.type} />
            {label && <span className="min-w-0 break-words text-sm text-slate-700">{label}</span>}
          </div>
        </div>
      </div>

      <dl className="mt-4 flex-1 space-y-2 text-sm">
        <CardRow icon={<UserIcon className="h-4 w-4" />} label="Chauffeur">
          <DriverSummary driver={vehicle.driver} callable />
        </CardRow>
        {specs && (
          <CardRow icon={<GaugeIcon className="h-4 w-4" />} label="Kilométrage et année">
            <span className="tabular-nums text-slate-700">{specs.charAt(0).toUpperCase() + specs.slice(1)}</span>
          </CardRow>
        )}
        <CardRow icon={<RouteIcon className="h-4 w-4" />} label="Missions">
          <span className="text-slate-700">{missionsLabel(vehicle.missions_count)}</span>
        </CardRow>
      </dl>

      {/* Très petit écran : quatre icônes sur une ligne ; sinon deux colonnes (dernière pleine largeur si impair). */}
      <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3 min-[375px]:grid min-[375px]:grid-cols-2 min-[375px]:[&>*:last-child:nth-child(odd)]:col-span-2">
        <CardAction to={`/vehicles/${vehicle.id}`} state={linkState} tone="view" label={`Voir ${plate}`} text="Voir" icon={<EyeIcon className="h-4 w-4" />} />
        {canEdit && (
          <CardAction
            to={`/vehicles/${vehicle.id}/edit`}
            state={formState}
            tone="edit"
            label={`Modifier ${plate}`}
            text="Modifier"
            icon={<PencilIcon className="h-4 w-4" />}
          />
        )}
        {canAssign && (
          <CardAction
            onClick={() => onAssign(vehicle)}
            tone="assign"
            label={`Chauffeur de ${plate}`}
            text="Chauffeur"
            icon={<UserPlusIcon className="h-4 w-4" />}
          />
        )}
        {deletable && (
          <CardAction onClick={() => onDelete(vehicle)} tone="danger" label={`Supprimer ${plate}`} text="Supprimer" icon={<TrashIcon className="h-4 w-4" />} />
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
    <div role="status" aria-busy="true" aria-label="Chargement des véhicules">
      <span className="sr-only">Chargement des véhicules…</span>
      <div className={`${TABLE_SHOWN} overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm`} aria-hidden="true">
        <div className="h-11 border-b border-slate-200 bg-slate-50" />
        {rows.map((row) => (
          <div key={row} className="flex items-center gap-6 border-b border-slate-100 px-4 py-3 last:border-0">
            <div className="w-28 space-y-1.5">
              <div className={`h-4 w-24 ${bar}`} />
              <div className="h-3 w-16 rounded bg-slate-100 motion-safe:animate-pulse" />
            </div>
            <div className={`h-5 w-20 ${bar}`} />
            <div className={`h-4 w-32 ${bar}`} />
            <div className={`h-4 w-10 ${bar}`} />
            <div className={`h-4 w-20 ${bar}`} />
            <div className="flex-1 space-y-1.5">
              <div className={`h-4 w-28 ${bar}`} />
              <div className="h-3 w-24 rounded bg-slate-100 motion-safe:animate-pulse" />
            </div>
            <div className="h-6 w-24 rounded-full bg-slate-100 motion-safe:animate-pulse" />
            <div className="h-8 w-36 rounded bg-slate-100 motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
      <div className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 ${CARDS_SHOWN}`} aria-hidden="true">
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
