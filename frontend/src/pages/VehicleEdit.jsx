import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import VehicleForm from '../components/VehicleForm';
import NotFound from '../components/NotFound';
import Loader from '../components/Loader';
import { ArrowLeftIcon, LockIcon } from '../components/icons';
import { useUpdateVehicle, useVehicle } from '../hooks/useVehicles';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useReturnTo } from '../hooks/useReturnTo';
import { canEditVehicle } from '../utils/vehicleAccess';
import { DEFAULT_VEHICLE_STATUS } from '../utils/vehicleTypes';
import { readId } from '../utils/listParams';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${FOCUS_RING}`;

/** Liste des véhicules d'origine (filtres compris), sinon la liste complète ; jamais une adresse externe. */
function listOrigin(from) {
  return typeof from === 'string' && /^\/vehicles(\?|$)/.test(from) ? from : '/vehicles';
}

/** Véhicule de l'API → valeurs du formulaire : pas de null, nombres en texte. */
function toFormValues(vehicle) {
  return {
    plate_number: vehicle.plate_number ?? '',
    type: vehicle.type ?? '',
    status: vehicle.status ?? DEFAULT_VEHICLE_STATUS,
    brand: vehicle.brand ?? '',
    model: vehicle.model ?? '',
    year: vehicle.year == null ? '' : String(vehicle.year),
    mileage: vehicle.mileage == null ? '' : String(vehicle.mileage),
    driver_id: '',
  };
}

export default function VehicleEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { can } = useAuth();
  const { showToast } = useToast();
  const validId = readId(id);
  const { data: vehicle, isLoading, isError, error, isFetchedAfterMount, refetch } = useVehicle(validId);
  const updateVehicle = useUpdateVehicle();

  const detailHref = `/vehicles/${id}`;
  const listHref = listOrigin(location.state?.from);
  // Enregistré → fiche (son « Retour à la liste » garde la liste d'origine) ;
  // annulé → page déclencheur (liste ou fiche), sinon la fiche.
  const originState = { from: location.state?.from, fromState: location.state?.fromState };
  const { goBack } = useReturnTo(detailHref);

  const backLink = (
    <Link to={listHref} className={`${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
      <ArrowLeftIcon className="h-4 w-4" />
      Retour à la liste
    </Link>
  );

  if (!validId || (isError && error?.status === 404)) {
    return <NotFound title="Véhicule introuvable" message="Ce véhicule n'existe pas ou a été supprimé." backLink={backLink} />;
  }

  if (isError) {
    return (
      <div className="mx-auto max-w-4xl rounded-xl border border-red-200 bg-red-50 p-6 text-center">
        <h1 className="text-lg font-semibold text-red-800">Impossible de charger ce véhicule</h1>
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error?.message || 'Impossible de charger ce véhicule.'}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => refetch()} className={`${BUTTON} border border-red-300 bg-white text-red-700 hover:bg-red-100`}>
            Réessayer
          </button>
          {backLink}
        </div>
      </div>
    );
  }

  // Le formulaire n'est pré-rempli qu'une fois, avec des données fraîches : une version
  // en cache pourrait être périmée et écraserait des changements récents.
  if (isLoading || !vehicle || !isFetchedAfterMount) return <Loader inline label="Chargement du véhicule…" />;

  // Même règle que le serveur : on explique plutôt que de laisser échouer l'envoi (403).
  if (!canEditVehicle(can)) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
          <LockIcon className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-lg font-semibold text-slate-900">Modification impossible</h1>
        <p className="mt-1 text-sm text-slate-500">Seuls un administrateur ou un superviseur peuvent modifier un véhicule.</p>
        <Link to={detailHref} state={originState} className={`${BUTTON} mt-5 border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
          <ArrowLeftIcon className="h-4 w-4" />
          Retour à la fiche
        </Link>
      </div>
    );
  }

  const plate = vehicle.plate_number;

  return (
    <VehicleForm
      key={vehicle.id}
      mode="edit"
      title={`Modifier ${plate}`}
      description="Seuls les champs modifiés sont enregistrés. Le chauffeur se change depuis la fiche du véhicule."
      breadcrumb={[{ label: 'Véhicules', to: listHref }, { label: plate, to: detailHref }, { label: 'Modifier' }]}
      defaultValues={toFormValues(vehicle)}
      save={(changes) => updateVehicle.mutateAsync({ id: vehicle.id, data: changes })}
      onSaved={(updated) => {
        if (updated) showToast(`Véhicule « ${updated.plate_number} » modifié.`);
        navigate(detailHref, { state: originState });
      }}
      onLeave={goBack}
    />
  );
}
