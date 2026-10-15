import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useDeleteFuelTransaction, useFuelTransaction } from '../hooks/useFuel';
import { useHereAsReturn } from '../hooks/useReturnTo';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import ConfirmDialog from '../components/ConfirmDialog';
import NotFound from '../components/NotFound';
import { AnomalyBadges, FuelVehicleLink } from '../components/FuelBadges';
import {
  AlertIcon,
  ArrowLeftIcon,
  BanknoteIcon,
  ClockIcon,
  DropletIcon,
  FuelIcon,
  GaugeIcon,
  MapPinIcon,
  PencilIcon,
  PhoneIcon,
  RouteIcon,
  TagIcon,
  TrashIcon,
  TruckIcon,
  UserIcon,
} from '../components/icons';
import { formatConsumption, formatCostPerKm, formatCostPerLiter, formatFcfa, formatLiters } from '../utils/fuel';
import { VEHICLE_TYPE_LABELS, formatMileage, vehicleLabel } from '../utils/vehicleTypes';
import { formatDate, formatDateTime } from '../utils/date';
import { formatPhone, phoneHref } from '../utils/phone';
import { readId } from '../utils/listParams';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${FOCUS_RING}`;
const OUTLINE = `${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
const PRIMARY = `${BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:bg-slate-950`;

// « 10 août 2026 » : jour du calendrier (AAAA-MM-JJ), lu en UTC pour ne jamais glisser à la veille.
const longDay = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });
const longDate = (day) => longDay.format(new Date(`${day}T00:00:00Z`));

/** Liste d'origine transmise par la page précédente (filtres compris) ; jamais une adresse externe. */
function listOrigin(from) {
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/fuel';
}

/** Modifié après l'enregistrement (plus d'une minute d'écart : pas la seule écriture initiale). */
function wasUpdated({ created_at: created, updated_at: updated }) {
  if (!created || !updated) return false;
  return new Date(updated).getTime() - new Date(created).getTime() > 60_000;
}

export default function FuelDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const backTo = listOrigin(location.state?.from);
  const backState = location.state?.fromState ?? null;
  const validId = readId(id);
  // Formulaire ouvert d'ici (Modifier) : « Annuler » y ramène.
  const here = useHereAsReturn();

  const { can } = useAuth();
  const { showToast } = useToast();
  const { data: transaction, isLoading, isError, error, refetch } = useFuelTransaction(validId);
  const deleteTransaction = useDeleteFuelTransaction();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  const backLink = (
    <Link to={backTo} state={backState} className={`${OUTLINE} col-span-2`}>
      <ArrowLeftIcon className="h-4 w-4" />
      Retour à la liste
    </Link>
  );

  if (!validId || (isError && error?.status === 404)) {
    return <NotFound title="Ravitaillement introuvable" message="Ce ravitaillement n'existe pas ou a été supprimé." backLink={backLink} />;
  }

  if (isError) {
    return (
      <div className="mx-auto max-w-6xl">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="text-lg font-semibold text-red-800">Impossible de charger ce ravitaillement</h1>
          <p role="alert" className="mt-1 text-sm text-red-700">
            {error?.message || 'Impossible de charger ce ravitaillement.'}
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

  if (isLoading || !transaction) return <DetailSkeleton />;

  const day = formatDate(transaction.transaction_date);
  const { vehicle } = transaction;
  const canEdit = can('fuel:update');
  const canDelete = can('fuel:delete');
  const anomalies = transaction.anomalies ?? [];

  function confirmDeletion() {
    setDeleteError(null);
    deleteTransaction.mutate(transaction.id, {
      onSuccess: () => {
        showToast(`Ravitaillement du ${day} supprimé.`);
        // Retour à la liste d'origine (filtres compris) ; elle ne le montre plus.
        navigate(backTo, { replace: true, state: backState });
      },
      onError: (err) => setDeleteError(err.message || 'Suppression impossible.'),
    });
  }

  return (
    <div className="mx-auto max-w-6xl">
      <nav aria-label="Fil d'Ariane" className="text-sm">
        <Link to={backTo} state={backState} className={`inline-flex min-h-6 items-center rounded text-slate-500 hover:text-slate-900 hover:underline ${FOCUS_RING}`}>
          Carburant
        </Link>
        <span className="mx-2 text-slate-400" aria-hidden="true">
          /
        </span>
        <span className="text-slate-700" aria-current="page">
          Ravitaillement du {day}
        </span>
      </nav>

      <header className="mt-3 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <span
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-800 to-slate-950 text-white shadow-sm"
            aria-hidden="true"
          >
            <FuelIcon className="h-7 w-7" />
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Ravitaillement du {longDate(transaction.transaction_date)}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-700">
              <FuelVehicleLink vehicle={vehicle} />
              {transaction.station && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPinIcon className="h-4 w-4 text-slate-500" />
                  {transaction.station}
                </span>
              )}
            </div>
            {anomalies.length > 0 && (
              <div className="mt-3">
                <AnomalyBadges anomalies={anomalies} />
              </div>
            )}
          </div>
        </div>

        {/* Mobile : « Retour » sur toute la largeur, les actions deux par deux. */}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end [&>*:last-child:nth-child(even)]:col-span-2">
          {backLink}
          {canEdit && (
            <Link
              to={`/fuel/${transaction.id}/edit`}
              state={{ from: location.state?.from, fromState: location.state?.fromState, returnTo: here }}
              className={PRIMARY}
            >
              <PencilIcon className="h-4 w-4" />
              Modifier
            </Link>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={() => {
                setDeleteError(null);
                setConfirmDelete(true);
              }}
              className={`${BUTTON} border border-red-200 bg-white text-red-600 hover:bg-red-50`}
            >
              <TrashIcon className="h-4 w-4" />
              Supprimer
            </button>
          )}
        </div>
      </header>

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card id="fuel-ticket" title="Ticket">
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-b-xl bg-slate-100 sm:grid-cols-4">
              <Figure icon={<DropletIcon className="h-4 w-4" />} label="Quantité" value={formatLiters(transaction.quantity_liters)} />
              <Figure icon={<BanknoteIcon className="h-4 w-4" />} label="Montant" value={formatFcfa(transaction.amount)} />
              <Figure icon={<TagIcon className="h-4 w-4" />} label="Coût par litre" value={formatCostPerLiter(transaction.cost_per_liter)} />
              <Figure icon={<MapPinIcon className="h-4 w-4" />} label="Station" value={transaction.station} missing="Non renseignée" wrap />
            </dl>
          </Card>

          <Card id="fuel-consumption" title="Consommation">
            {/* Cinq chiffres : le dernier occupe la place libre de sa ligne (jamais une case vide). */}
            <dl className="grid grid-cols-2 gap-px overflow-hidden bg-slate-100 sm:grid-cols-3 [&>*:last-child]:col-span-2">
              <Figure icon={<GaugeIcon className="h-4 w-4" />} label="Kilométrage" value={formatMileage(transaction.mileage)} />
              <Figure icon={<GaugeIcon className="h-4 w-4" />} label="Relevé précédent" value={formatMileage(transaction.previous_mileage)} missing="Aucun" />
              <Figure
                icon={<RouteIcon className="h-4 w-4" />}
                label="Distance"
                value={transaction.distance_km == null ? null : `+${formatMileage(transaction.distance_km)}`}
                missing="Inconnue"
              />
              <Figure icon={<DropletIcon className="h-4 w-4" />} label="Consommation" value={formatConsumption(transaction.consumption_l_per_100km)} missing="Non calculable" />
              <Figure icon={<BanknoteIcon className="h-4 w-4" />} label="Coût au km" value={formatCostPerKm(transaction.cost_per_km)} missing="Non calculable" />
            </dl>
            <p className="rounded-b-xl border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              {transaction.distance_km == null
                ? 'Premier plein enregistré pour ce véhicule : la distance et la consommation seront connues au plein suivant.'
                : transaction.distance_km === 0
                  ? 'Même relevé que le plein précédent : consommation non calculable.'
                  : 'Méthode « plein à plein » : les litres de ce plein couvrent la distance parcourue depuis le plein précédent.'}
            </p>
          </Card>

          {anomalies.length > 0 && (
            <section aria-labelledby="fuel-anomalies-title" className="rounded-xl border border-orange-200 bg-orange-50 shadow-sm">
              <h2 id="fuel-anomalies-title" className="flex items-center gap-2 border-b border-orange-200 px-5 py-3 text-base font-semibold text-orange-900">
                <AlertIcon className="h-5 w-5 text-orange-700" />
                Anomalies détectées
              </h2>
              <ul className="space-y-2 px-5 py-4 text-sm text-orange-900">
                {anomalies.map((anomaly) => (
                  <li key={anomaly.code} className="flex gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" aria-hidden="true" />
                    {anomaly.message}
                  </li>
                ))}
              </ul>
              <p className="px-5 pb-4 text-xs text-orange-800">
                À vérifier : ticket, saisie, ou consommation réelle du véhicule. Seuils : consommation au-delà du double de la moyenne du véhicule, prix du
                litre supérieur de 50 % à la moyenne de la flotte sur 90 jours.
              </p>
            </section>
          )}
        </div>

        <div className="min-w-0 space-y-6 lg:sticky lg:top-6">
          <VehicleCard vehicle={vehicle} />
          <Card id="fuel-trace" title="Traçabilité">
            <dl className="divide-y divide-slate-100">
              <InfoRow icon={<UserIcon className="h-4 w-4" />} label="Saisi par">
                {transaction.recorded_by ? <span className="font-medium text-slate-900">{transaction.recorded_by}</span> : <Missing>Inconnu</Missing>}
              </InfoRow>
              <InfoRow icon={<ClockIcon className="h-4 w-4" />} label="Enregistré le">
                <time dateTime={transaction.created_at} className="tabular-nums text-slate-900">
                  {formatDateTime(transaction.created_at)}
                </time>
              </InfoRow>
              {wasUpdated(transaction) && (
                <InfoRow icon={<PencilIcon className="h-4 w-4" />} label="Modifié le">
                  <time dateTime={transaction.updated_at} className="tabular-nums text-slate-900">
                    {formatDateTime(transaction.updated_at)}
                  </time>
                </InfoRow>
              )}
            </dl>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Supprimer ce ravitaillement ?"
        message={`Le ravitaillement du ${day}${vehicle ? ` (${vehicle.plate_number}, ` : ' ('}${formatLiters(transaction.quantity_liters)}, ${formatFcfa(
          transaction.amount
        )}) sera supprimé. Les coûts au kilomètre du plein suivant de ce véhicule seront recalculés.`}
        confirmLabel="Supprimer"
        loading={deleteTransaction.isPending}
        error={deleteError}
        onConfirm={confirmDeletion}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}

function Card({ id, title, children }) {
  return (
    <section aria-labelledby={id} className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <h2 id={id} className="border-b border-slate-100 px-5 py-3 text-base font-semibold text-slate-900">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Chiffre clé d'une carte : libellé, valeur (ou mention si inconnue). */
function Figure({ icon, label, value, missing = '—', wrap = false }) {
  return (
    <div className="min-w-0 bg-white px-5 py-4">
      <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
        <span aria-hidden="true">{icon}</span>
        {label}
      </dt>
      <dd className={`mt-1 text-lg font-semibold tabular-nums ${value ? 'text-slate-900' : 'text-base font-medium text-slate-500'} ${wrap ? 'break-words' : ''}`}>
        {value ?? missing}
      </dd>
    </div>
  );
}

function VehicleCard({ vehicle }) {
  const driver = vehicle?.driver ?? null;
  const details = vehicle ? [VEHICLE_TYPE_LABELS[vehicle.type] ?? vehicle.type, vehicleLabel(vehicle)].filter(Boolean).join(' · ') : '';
  return (
    <Card id="fuel-vehicle" title="Véhicule">
      {vehicle ? (
        <dl className="divide-y divide-slate-100">
          <InfoRow icon={<TruckIcon className="h-4 w-4" />} label="Immatriculation">
            <FuelVehicleLink vehicle={vehicle} />
            {details && <span className="block text-slate-600">{details}</span>}
          </InfoRow>
          {!vehicle.is_deleted && (
            <>
              <InfoRow icon={<GaugeIcon className="h-4 w-4" />} label="Compteur actuel">
                {vehicle.mileage != null ? <span className="font-medium tabular-nums text-slate-900">{formatMileage(vehicle.mileage)}</span> : <Missing>Non renseigné</Missing>}
              </InfoRow>
              <InfoRow icon={<UserIcon className="h-4 w-4" />} label="Chauffeur actuel">
                {driver ? (
                  <>
                    <span className="block break-words font-medium text-slate-900">{driver.full_name}</span>
                    {driver.phone && (
                      <a
                        href={phoneHref(driver.phone)}
                        className={`inline-flex min-h-11 items-center gap-1.5 rounded tabular-nums text-slate-700 hover:text-slate-900 hover:underline sm:min-h-6 ${FOCUS_RING}`}
                      >
                        <PhoneIcon className="h-4 w-4 text-slate-500" />
                        {formatPhone(driver.phone)}
                      </a>
                    )}
                  </>
                ) : (
                  <Missing>Aucun chauffeur affecté</Missing>
                )}
              </InfoRow>
            </>
          )}
        </dl>
      ) : (
        <p className="px-5 py-4 text-sm text-slate-500">Véhicule inconnu.</p>
      )}
    </Card>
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

// Squelette à la forme de la page : rien ne saute à l'arrivée des données.
function DetailSkeleton() {
  const bar = 'rounded bg-slate-200 motion-safe:animate-pulse';
  return (
    <div role="status" aria-busy="true" aria-label="Chargement du ravitaillement" className="mx-auto max-w-6xl">
      <span className="sr-only">Chargement du ravitaillement…</span>
      <div aria-hidden="true">
        <div className={`h-4 w-48 ${bar}`} />
        <div className="mt-4 flex items-center gap-4">
          <div className="h-14 w-14 rounded-2xl bg-slate-200 motion-safe:animate-pulse" />
          <div className="space-y-2">
            <div className={`h-7 w-72 max-w-full ${bar}`} />
            <div className={`h-5 w-56 max-w-full ${bar}`} />
          </div>
        </div>
        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <div className="h-36 rounded-xl border border-slate-200 bg-white" />
            <div className="h-48 rounded-xl border border-slate-200 bg-white" />
          </div>
          <div className="space-y-6">
            <div className="h-56 rounded-xl border border-slate-200 bg-white" />
            <div className="h-40 rounded-xl border border-slate-200 bg-white" />
          </div>
        </div>
      </div>
    </div>
  );
}
