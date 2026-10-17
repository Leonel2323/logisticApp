import { useCallback, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  useDeleteFuelTransaction,
  useExportFuel,
  useFuelAnomalies,
  useFuelStations,
  useFuelStats,
  useFuelTransactions,
} from '../hooks/useFuel';
import { useVehicle, useVehicleSearch } from '../hooks/useVehicles';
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
import EmptyState from '../components/EmptyState';
import { AnomalyBadges, FuelVehicleLink } from '../components/FuelBadges';
import { DraftsButton } from '../components/DraftsNotice';
import {
  AlertIcon,
  BanknoteIcon,
  DownloadIcon,
  DropletIcon,
  EyeIcon,
  FuelIcon,
  GaugeIcon,
  MapPinIcon,
  PencilIcon,
  PlusIcon,
  TagIcon,
  TrashIcon,
} from '../components/icons';
import {
  formatCompactFcfa,
  formatConsumption,
  formatCostPerKm,
  formatCostPerLiter,
  formatFcfa,
  formatLiters,
} from '../utils/fuel';
import { VEHICLE_TYPE_LABELS, formatMileage, vehicleLabel } from '../utils/vehicleTypes';
import { formatDate, todayInDouala } from '../utils/date';
import { PAGE_SIZES, readId, readPagination, readText } from '../utils/listParams';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${FOCUS_RING}`;
// Huit colonnes, dont quatre de chiffres : le tableau demande ~1100 px de contenu, soit un
// écran d'au moins 1440 px (menu latéral compris). En dessous, des cartes.
const TABLE_SHOWN = 'hidden min-[1440px]:block';
const CARDS_SHOWN = 'min-[1440px]:hidden';

const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;
const suspiciousCount = (count) => `${count} transaction${count > 1 ? 's' : ''} suspecte${count > 1 ? 's' : ''}`;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Vrai jour AAAA-MM-JJ lu dans l'URL (« 2026-02-30 » refusé), ou null. */
function readDay(value) {
  if (!DAY.test(value ?? '')) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

/**
 * Filtres lus dans l'URL, nettoyés : une URL modifiée à la main ne doit jamais provoquer un
 * 400 de l'API (id non numérique, date impossible, limite hors bornes…). Une période à
 * l'envers est remise dans l'ordre plutôt qu'ignorée.
 */
function readFilters(searchParams) {
  const filters = {};
  const vehicleId = readId(searchParams.get('vehicle_id'));
  if (vehicleId) filters.vehicle_id = vehicleId;
  const station = readText(searchParams.get('station'));
  if (station) filters.station = station;
  let from = readDay(searchParams.get('date_from'));
  let to = readDay(searchParams.get('date_to'));
  if (from && to && from > to) [from, to] = [to, from];
  if (from) filters.date_from = from;
  if (to) filters.date_to = to;
  const search = readText(searchParams.get('search'));
  if (search) filters.search = search;
  if (searchParams.get('suspectes') === '1') filters.suspectes = '1';
  return { ...filters, ...readPagination(searchParams) };
}

/** « Du 01/08/2026 au 31/08/2026 », « Depuis le … », « Jusqu'au … » ou « Toutes périodes ». */
function periodLabel({ date_from: from, date_to: to }) {
  if (from && to) return from === to ? `Le ${formatDate(from)}` : `Du ${formatDate(from)} au ${formatDate(to)}`;
  if (from) return `Depuis le ${formatDate(from)}`;
  if (to) return `Jusqu’au ${formatDate(to)}`;
  return 'Toutes périodes';
}

/** « le ravitaillement du 10/08/2026 (TRSRLT0018) » : nom accessible des actions d'une ligne. */
function refuelName(transaction) {
  const plate = transaction.vehicle?.plate_number;
  return `le ravitaillement du ${formatDate(transaction.transaction_date)}${plate ? ` (${plate})` : ''}`;
}

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** Lance le téléchargement d'un fichier reçu de l'API. */
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Libéré une fois le téléchargement lancé (le libérer avant l'annulerait dans certains navigateurs).
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export default function Fuel() {
  const navigate = useNavigate();
  const location = useLocation();
  // La fiche ramène à cette liste, filtres et page compris.
  const linkState = { from: `${location.pathname}${location.search}` };
  // Formulaires ouverts d'ici : « Annuler » y ramène, filtres compris.
  const here = useHereAsReturn();
  const formState = { ...linkState, returnTo: here };
  // Actions affichées selon les droits ; le serveur refuse de toute façon (403).
  const { can } = useAuth();
  const canCreate = can('fuel:create');
  const canEdit = can('fuel:update');
  const canDelete = can('fuel:delete');
  // Détection de fraude : bandeau et filtre « suspectes » pour les responsables seulement
  // (le serveur ne transmet les anomalies qu'à eux).
  const seesAnomalies = can('fuel:anomalies');
  const { showToast } = useToast();
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState(null);

  const { filters, updateParams, handleFilterChange, resetFilters } = useListParams(readFilters);
  const suspiciousOnly = seesAnomalies && filters.suspectes === '1';
  const { suspectes: _suspectes, ...listQuery } = filters;
  // Sélection = filtres sans la pagination : base des KPIs et de l'export.
  const { page: _page, limit: _limit, ...selection } = listQuery;
  const hasFilters = Object.keys(selection).length > 0 || suspiciousOnly;

  const allTransactions = useFuelTransactions(listQuery, { enabled: !suspiciousOnly });
  const suspiciousTransactions = useFuelAnomalies(listQuery, { enabled: suspiciousOnly });
  const { data, isLoading, isFetching, isError, error, refetch } = suspiciousOnly ? suspiciousTransactions : allTransactions;
  const stats = useFuelStats(selection);
  const stations = useFuelStations();
  const vehicleSearch = useVehicleSearch();
  const listedVehicle = filters.vehicle_id ? vehicleSearch.vehicles.find((vehicle) => String(vehicle.id) === filters.vehicle_id) : null;
  // Véhicule filtré absent des résultats de recherche (lien partagé) : sa fiche donne la plaque.
  const chosenVehicle = useVehicle(filters.vehicle_id && !listedVehicle ? filters.vehicle_id : null);
  const deleteTransaction = useDeleteFuelTransaction();
  const exportFuel = useExportFuel();

  const transactions = data?.transactions ?? [];
  const pagination = data?.pagination ?? { page: filters.page, limit: filters.limit, total: 0 };
  usePageClamp({ data, isFetching, total: pagination.total, limit: pagination.limit, page: filters.page, updateParams });

  const vehiclePlate = listedVehicle?.plate_number ?? chosenVehicle.data?.plate_number ?? null;
  const vehicleOptions = vehicleSearch.vehicles.map((vehicle) => ({
    value: String(vehicle.id),
    label: vehicle.plate_number,
    hint: [VEHICLE_TYPE_LABELS[vehicle.type], vehicleLabel(vehicle)].filter(Boolean).join(' · '),
  }));
  const stationOptions = (stations.data ?? []).map((station) => ({ value: station.name, label: station.name, hint: plural(station.count, 'plein') }));
  // Station de l'URL hors de la liste (orthographe différente) : proposée telle quelle.
  if (filters.station && !stationOptions.some((option) => option.value.toLowerCase() === filters.station.toLowerCase())) {
    stationOptions.unshift({ value: filters.station, label: filters.station });
  }

  const filterFields = [
    { key: 'search', label: 'Recherche', type: 'text', placeholder: 'Station ou plaque…', primary: true, grow: true },
    {
      key: 'vehicle_id',
      label: 'Véhicule',
      type: 'combobox',
      options: vehicleOptions,
      onSearch: vehicleSearch.onSearch,
      loading: vehicleSearch.searching,
      selectedLabel: vehiclePlate ?? (filters.vehicle_id ? `Véhicule #${filters.vehicle_id}` : null),
      placeholder: 'Tous les véhicules',
    },
    {
      key: 'station',
      label: 'Station',
      type: 'combobox',
      options: stationOptions,
      loading: stations.isLoading,
      selectedLabel: filters.station ?? null,
      placeholder: 'Toutes les stations',
    },
    {
      key: 'period',
      label: 'Période',
      type: 'period',
      from: { key: 'date_from', label: 'Du', max: filters.date_to ?? todayInDouala() },
      to: { key: 'date_to', label: 'Au', min: filters.date_from },
    },
  ];

  // Indicateurs : la sélection entière (pas la page), sur les mêmes filtres que la liste.
  const kpi = stats.data;
  const kpiValue = (value) => (stats.isError ? '—' : (value ?? '—'));
  const compactedAmount = kpi && Math.abs(kpi.total_amount) >= 1_000_000;
  const amountHint = !kpi
    ? undefined
    : compactedAmount
      ? `exactement ${formatFcfa(kpi.total_amount)}`
      : kpi.cost_per_km_avg != null
        ? `${formatCostPerKm(kpi.cost_per_km_avg)} en moyenne`
        : 'coût au km encore inconnu';
  const consumptionHint = !kpi ? undefined : kpi.total_distance_km > 0 ? `sur ${formatMileage(kpi.total_distance_km)} parcourus` : 'distance encore inconnue';
  const anomaliesCount = kpi?.anomalies_count ?? 0;
  const showAnomalyBanner = seesAnomalies && (suspiciousOnly || anomaliesCount > 0);

  function openDeleteDialog(transaction) {
    setDeleteError(null);
    setDeleteTarget(transaction);
  }

  const closeDeleteDialog = useCallback(() => {
    setDeleteTarget(null);
    setDeleteError(null);
  }, []);

  function handleDeleteConfirm() {
    if (!deleteTarget) return;
    const date = formatDate(deleteTarget.transaction_date);
    setDeleteError(null);
    deleteTransaction.mutate(deleteTarget.id, {
      onSuccess: () => {
        setDeleteTarget(null);
        showToast(`Ravitaillement du ${date} supprimé.`);
      },
      onError: (err) => setDeleteError(err.message || 'Suppression impossible.'),
    });
  }

  function handleExport() {
    exportFuel.mutate(suspiciousOnly ? { ...selection, suspicious: true } : selection, {
      onSuccess: ({ blob, filename }) => {
        downloadBlob(blob, filename);
        showToast(`Export prêt : ${filename}`);
      },
      onError: (err) => showToast(err.message || 'L’export a échoué. Réessayez dans un instant.', 'error'),
    });
  }

  const openCreate = () => navigate('/fuel/new', { state: { returnTo: here } });
  const nothingToExport = !isLoading && pagination.total === 0;
  const cardProps = { linkState, formState, canEdit, canDelete, onDelete: openDeleteDialog };

  const columns = [
    {
      key: 'transaction_date',
      label: 'Date',
      render: (transaction) => (
        <div className="flex flex-col items-start gap-1">
          <time dateTime={transaction.transaction_date} className="font-medium tabular-nums text-slate-900">
            {formatDate(transaction.transaction_date)}
          </time>
          {/* Espace : le lecteur d'écran sépare la date du badge (« 10/08/2026 Suspecte »). */}{' '}
          <AnomalyBadges compact anomalies={transaction.anomalies} />
        </div>
      ),
    },
    {
      key: 'vehicle',
      label: 'Véhicule',
      render: (transaction) => (
        <div className="min-w-0">
          <FuelVehicleLink vehicle={transaction.vehicle} state={linkState} />
          {transaction.vehicle?.type && <p className="text-xs text-slate-500">{VEHICLE_TYPE_LABELS[transaction.vehicle.type] ?? transaction.vehicle.type}</p>}
        </div>
      ),
    },
    { key: 'quantity_liters', label: 'Quantité', align: 'right', render: (t) => <span className="tabular-nums">{formatLiters(t.quantity_liters)}</span> },
    {
      key: 'amount',
      label: 'Montant',
      align: 'right',
      render: (t) => <span className="font-medium tabular-nums text-slate-900">{formatFcfa(t.amount)}</span>,
    },
    { key: 'cost_per_liter', label: 'Coût/L', align: 'right', render: (t) => <span className="tabular-nums">{formatCostPerLiter(t.cost_per_liter) ?? '—'}</span> },
    {
      key: 'mileage',
      label: 'Kilométrage',
      align: 'right',
      render: (t) => (
        <div className="tabular-nums">
          <p>{formatMileage(t.mileage)}</p>
          <p className="text-xs text-slate-500">{t.distance_km == null ? 'Premier relevé' : `+${formatMileage(t.distance_km)}`}</p>
        </div>
      ),
    },
    {
      key: 'station',
      label: 'Station',
      render: (t) =>
        t.station ? (
          <span className="block max-w-40 truncate" title={t.station}>
            {t.station}
          </span>
        ) : (
          <span className="text-slate-500">Non renseignée</span>
        ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (transaction) => {
        const name = refuelName(transaction);
        return (
          <div className="-ml-2 flex items-center gap-1">
            <IconAction to={`/fuel/${transaction.id}`} state={linkState} tone="view" label={`Voir ${name}`} title="Voir">
              <EyeIcon className="h-4 w-4" />
            </IconAction>
            {canEdit && (
              <IconAction to={`/fuel/${transaction.id}/edit`} state={formState} tone="edit" label={`Modifier ${name}`} title="Modifier">
                <PencilIcon className="h-4 w-4" />
              </IconAction>
            )}
            {canDelete && (
              <IconAction onClick={() => openDeleteDialog(transaction)} tone="danger" label={`Supprimer ${name}`} title="Supprimer">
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
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Carburant</h1>
          <p className="mt-1 text-sm text-slate-500" aria-live="polite">
            {isLoading ? (
              <span className="inline-block h-4 w-24 rounded bg-slate-200 align-middle motion-safe:animate-pulse" aria-hidden="true" />
            ) : (
              <>
                <span className="font-medium tabular-nums text-slate-700">{plural(pagination.total, 'ravitaillement')}</span>
                <span className="hidden sm:inline"> · pleins de la flotte, coûts et consommation</span>
              </>
            )}
          </p>
        </div>
        <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row">
          <button
            type="button"
            onClick={handleExport}
            disabled={exportFuel.isPending || nothingToExport}
            aria-label="Exporter en CSV"
            aria-busy={exportFuel.isPending || undefined}
            title={nothingToExport ? 'Aucune transaction à exporter.' : 'Toutes les transactions filtrées, au format Excel (CSV)'}
            className={`${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-white`}
          >
            {exportFuel.isPending ? (
              <span className="h-4 w-4 rounded-full border-2 border-slate-300 border-t-slate-700 motion-safe:animate-spin" aria-hidden="true" />
            ) : (
              <DownloadIcon className="h-4 w-4" />
            )}
            {exportFuel.isPending ? 'Export…' : 'Exporter'}
          </button>
          <DraftsButton resource="fuel" />
          {canCreate && (
            <button type="button" onClick={openCreate} className={`${BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:bg-slate-950`}>
              <PlusIcon className="h-4 w-4" />
              Nouveau ravitaillement
            </button>
          )}
        </div>
      </header>

      {showAnomalyBanner && (
        <section aria-label="Anomalies détectées" className="mt-6 flex flex-col gap-3 rounded-xl border border-orange-200 bg-orange-50 p-4 sm:flex-row sm:items-center">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-orange-100 text-orange-700" aria-hidden="true">
            <AlertIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-orange-900" aria-live="polite">
              {suspiciousOnly ? 'Seules les transactions suspectes sont affichées.' : `${suspiciousCount(anomaliesCount)} dans cette sélection`}
            </p>
            <p className="mt-0.5 text-sm text-orange-800">
              Consommation au-delà du double de la moyenne du véhicule, ou prix du litre supérieur de 50 % à la moyenne de la flotte.
            </p>
          </div>
          {suspiciousOnly ? (
            <button
              type="button"
              onClick={() => updateParams({ suspectes: null, page: 1 })}
              className={`${BUTTON} shrink-0 border border-orange-300 bg-white text-orange-900 hover:bg-orange-100`}
            >
              Afficher toutes les transactions
            </button>
          ) : (
            <button
              type="button"
              onClick={() => updateParams({ suspectes: '1', page: 1 })}
              className={`${BUTTON} shrink-0 bg-orange-700 text-white shadow-sm hover:bg-orange-800`}
            >
              Voir les transactions suspectes
            </button>
          )}
        </section>
      )}

      <section aria-label="Indicateurs de la sélection" className="mt-6">
        <p className="mb-2 flex flex-wrap items-center gap-x-2 text-xs font-medium uppercase tracking-wide text-slate-500">
          {periodLabel(selection)}
          {vehiclePlate && <span className="font-mono normal-case tracking-normal text-slate-600">· {vehiclePlate}</span>}
          {selection.station && <span className="normal-case tracking-normal text-slate-600">· {selection.station}</span>}
        </p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            variant="kpi"
            label="Total litres"
            value={kpiValue(formatLiters(kpi?.total_liters))}
            hint={kpi ? plural(kpi.count, 'ravitaillement') : undefined}
            icon={<DropletIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="blue"
            loading={stats.isLoading}
          />
          <StatCard
            variant="kpi"
            label="Montant total"
            value={kpiValue(formatCompactFcfa(kpi?.total_amount))}
            hint={amountHint}
            icon={<BanknoteIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="emerald"
            loading={stats.isLoading}
          />
          <StatCard
            variant="kpi"
            label="Coût moyen par litre"
            value={kpiValue(formatCostPerLiter(kpi?.cost_per_liter_avg))}
            hint={kpi ? 'moyenne pondérée' : undefined}
            icon={<TagIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="slate"
            loading={stats.isLoading}
          />
          <StatCard
            variant="kpi"
            label="Consommation moyenne"
            value={kpiValue(formatConsumption(kpi?.consumption_l_per_100km_avg))}
            hint={consumptionHint}
            icon={<GaugeIcon className="h-4 w-4 sm:h-5 sm:w-5" />}
            tone="slate"
            loading={stats.isLoading}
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

      <section aria-label="Liste des ravitaillements" className="mt-4">
        {isError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
            <p className="text-sm text-red-700">{error?.message || 'Impossible de charger les ravitaillements.'}</p>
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
        ) : transactions.length === 0 ? (
          <EmptyState
            title="Aucun ravitaillement"
            hasFilters={hasFilters}
            filteredMessage="Aucun ravitaillement ne correspond à ces filtres. Élargissez la période, ou changez de véhicule ou de station."
            emptyMessage="Enregistrez le premier plein : véhicule, litres, montant et relevé du compteur."
            readOnlyMessage="Aucun ravitaillement n’est encore enregistré."
            createLabel="Enregistrer un ravitaillement"
            icon={<FuelIcon className="h-6 w-6" />}
            onReset={resetFilters}
            onCreate={canCreate ? openCreate : undefined}
          />
        ) : (
          <div aria-busy={isFetching} className="relative">
            {/* Changement de page ou de filtre : l'ancienne liste reste lisible, atténuée. */}
            {isFetching && (
              <div className="absolute inset-x-0 -top-2 h-0.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                <div className="h-full w-1/3 rounded-full bg-slate-600 motion-safe:animate-pulse" />
              </div>
            )}
            <div className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : 'opacity-100'}`}>
              {/* Grand écran (≥ 1440 px) : tableau */}
              <div className={`${TABLE_SHOWN} overflow-hidden rounded-xl shadow-sm`}>
                <Table columns={columns} data={transactions} emptyMessage="Aucun ravitaillement." />
              </div>

              {/* Mobile, tablette et portable : cartes */}
              <ul aria-label="Ravitaillements" className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 ${CARDS_SHOWN}`}>
                {transactions.map((transaction) => (
                  <li key={transaction.id}>
                    <FuelCard transaction={transaction} {...cardProps} />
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
        title="Supprimer ce ravitaillement ?"
        message={
          deleteTarget
            ? `${capitalize(refuelName(deleteTarget)).replace(/\)$/, '')}${deleteTarget.vehicle ? ', ' : ' ('}${formatLiters(deleteTarget.quantity_liters)}, ${formatFcfa(
                deleteTarget.amount
              )}) sera supprimé. Les coûts au kilomètre du plein suivant de ce véhicule seront recalculés.`
            : ''
        }
        confirmLabel="Supprimer"
        loading={deleteTransaction.isPending}
        error={deleteError}
        onConfirm={handleDeleteConfirm}
        onCancel={closeDeleteDialog}
      />
    </div>
  );
}

function FuelCard({ transaction, linkState, formState, canEdit, canDelete, onDelete }) {
  const name = refuelName(transaction);
  const { vehicle } = transaction;
  return (
    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-slate-100 to-slate-200 text-slate-600 ring-1 ring-inset ring-slate-300/60"
            aria-hidden="true"
          >
            <FuelIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="font-semibold tabular-nums text-slate-900">
              <time dateTime={transaction.transaction_date}>{formatDate(transaction.transaction_date)}</time>
            </p>
            <div className="flex flex-wrap items-center gap-x-2 text-sm">
              <FuelVehicleLink vehicle={vehicle} state={linkState} className="min-h-11 break-all sm:min-h-6" />
              {vehicle?.type && <span className="text-xs text-slate-500">{VEHICLE_TYPE_LABELS[vehicle.type] ?? vehicle.type}</span>}
            </div>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-lg font-semibold tabular-nums text-slate-900">{formatFcfa(transaction.amount)}</p>
          <p className="text-xs tabular-nums text-slate-500">{formatCostPerLiter(transaction.cost_per_liter)}</p>
        </div>
      </div>

      {transaction.anomalies?.length > 0 && (
        <div className="mt-3">
          <AnomalyBadges anomalies={transaction.anomalies} />
        </div>
      )}

      <dl className="mt-4 flex-1 space-y-2 text-sm">
        <CardRow icon={<DropletIcon className="h-4 w-4" />} label="Quantité">
          <span className="tabular-nums text-slate-700">{formatLiters(transaction.quantity_liters)}</span>
          {transaction.consumption_l_per_100km != null && (
            <span className="tabular-nums text-slate-500"> · {formatConsumption(transaction.consumption_l_per_100km)}</span>
          )}
        </CardRow>
        <CardRow icon={<GaugeIcon className="h-4 w-4" />} label="Kilométrage">
          <span className="tabular-nums text-slate-700">{formatMileage(transaction.mileage)}</span>
          <span className="tabular-nums text-slate-500">
            {' '}
            · {transaction.distance_km == null ? 'premier relevé' : `+${formatMileage(transaction.distance_km)}`}
          </span>
        </CardRow>
        <CardRow icon={<MapPinIcon className="h-4 w-4" />} label="Station">
          {transaction.station ? (
            <span className="break-words text-slate-700">{transaction.station}</span>
          ) : (
            <span className="text-slate-500">Station non renseignée</span>
          )}
        </CardRow>
      </dl>

      {/* Très petit écran : icônes seules sur une ligne ; sinon colonnes (dernière pleine largeur si impair). */}
      <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3 min-[375px]:grid min-[375px]:grid-cols-2 min-[375px]:[&>*:last-child:nth-child(odd)]:col-span-2">
        <CardAction to={`/fuel/${transaction.id}`} state={linkState} tone="view" label={`Voir ${name}`} text="Voir" icon={<EyeIcon className="h-4 w-4" />} />
        {canEdit && (
          <CardAction to={`/fuel/${transaction.id}/edit`} state={formState} tone="edit" label={`Modifier ${name}`} text="Modifier" icon={<PencilIcon className="h-4 w-4" />} />
        )}
        {canDelete && (
          <CardAction onClick={() => onDelete(transaction)} tone="danger" label={`Supprimer ${name}`} text="Supprimer" icon={<TrashIcon className="h-4 w-4" />} />
        )}
      </div>
    </article>
  );
}

function CardRow({ icon, label, children }) {
  return (
    <div className="flex items-start gap-2.5">
      <dt className="flex h-5 w-4 shrink-0 items-center justify-center text-slate-400">
        {icon}
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="min-w-0 flex-1 leading-5">{children}</dd>
    </div>
  );
}

// Squelette à la forme exacte du contenu : rien ne saute quand les données arrivent.
function ListSkeleton() {
  const rows = Array.from({ length: 6 }, (_, index) => index);
  const bar = 'rounded bg-slate-200 motion-safe:animate-pulse';
  const soft = 'rounded bg-slate-100 motion-safe:animate-pulse';
  return (
    <div role="status" aria-busy="true" aria-label="Chargement des ravitaillements">
      <span className="sr-only">Chargement des ravitaillements…</span>
      <div className={`${TABLE_SHOWN} overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm`} aria-hidden="true">
        <div className="h-11 border-b border-slate-200 bg-slate-50" />
        {rows.map((row) => (
          <div key={row} className="flex items-center gap-6 border-b border-slate-100 px-4 py-3 last:border-0">
            <div className={`h-4 w-20 ${bar}`} />
            <div className="w-28 space-y-1.5">
              <div className={`h-4 w-24 ${bar}`} />
              <div className={`h-3 w-14 ${soft}`} />
            </div>
            <div className={`ml-auto h-4 w-14 ${bar}`} />
            <div className={`h-4 w-24 ${bar}`} />
            <div className={`h-4 w-20 ${bar}`} />
            <div className="w-24 space-y-1.5">
              <div className={`ml-auto h-4 w-20 ${bar}`} />
              <div className={`ml-auto h-3 w-14 ${soft}`} />
            </div>
            <div className={`h-4 w-28 ${bar}`} />
            <div className={`h-8 w-28 ${soft}`} />
          </div>
        ))}
      </div>
      <div className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 ${CARDS_SHOWN}`} aria-hidden="true">
        {rows.map((row) => (
          <div key={row} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-slate-200 motion-safe:animate-pulse" />
                <div className="space-y-2">
                  <div className={`h-4 w-20 ${bar}`} />
                  <div className={`h-4 w-24 ${soft}`} />
                </div>
              </div>
              <div className="space-y-2">
                <div className={`h-5 w-24 ${bar}`} />
                <div className={`ml-auto h-3 w-16 ${soft}`} />
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <div className={`h-4 w-2/3 ${soft}`} />
              <div className={`h-4 w-1/2 ${soft}`} />
              <div className={`h-4 w-3/5 ${soft}`} />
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
