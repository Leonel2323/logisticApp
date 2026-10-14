import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import DriverForm from '../components/DriverForm';
import NotFound from '../components/NotFound';
import Loader from '../components/Loader';
import { ArrowLeftIcon, LockIcon } from '../components/icons';
import { useDriver, useUpdateDriver } from '../hooks/useDrivers';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useReturnTo } from '../hooks/useReturnTo';
import { canEditDriver } from '../utils/driverAccess';
import { DEFAULT_DRIVER_STATUS, driverFullName } from '../utils/driverTypes';
import { readId } from '../utils/listParams';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${FOCUS_RING}`;

/** Liste des chauffeurs d'origine (filtres compris), sinon la liste complète ; jamais une adresse externe. */
function listOrigin(from) {
  return typeof from === 'string' && /^\/drivers(\?|$)/.test(from) ? from : '/drivers';
}

/** Chauffeur de l'API → valeurs du formulaire : pas de null. */
function toFormValues(driver) {
  return {
    first_name: driver.first_name ?? '',
    last_name: driver.last_name ?? '',
    phone: driver.phone ?? '',
    email: driver.email ?? '',
    permit_number: driver.permit_number ?? '',
    permit_category: driver.permit_category ?? '',
    permit_expiry: driver.permit_expiry ? driver.permit_expiry.slice(0, 10) : '',
    status: driver.status ?? DEFAULT_DRIVER_STATUS,
  };
}

export default function DriverEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { can } = useAuth();
  const { showToast } = useToast();
  const validId = readId(id);
  const { data: driver, isLoading, isError, error, isFetchedAfterMount, refetch } = useDriver(validId);
  const updateDriver = useUpdateDriver();

  const detailHref = `/drivers/${id}`;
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
    return <NotFound title="Chauffeur introuvable" message="Ce chauffeur n'existe pas ou a été supprimé." backLink={backLink} />;
  }

  if (isError) {
    return (
      <div className="mx-auto max-w-4xl rounded-xl border border-red-200 bg-red-50 p-6 text-center">
        <h1 className="text-lg font-semibold text-red-800">Impossible de charger ce chauffeur</h1>
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error?.message || 'Impossible de charger ce chauffeur.'}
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
  if (isLoading || !driver || !isFetchedAfterMount) return <Loader inline label="Chargement du chauffeur…" />;

  // Même règle que le serveur : on explique plutôt que de laisser échouer l'envoi (403).
  if (!canEditDriver(can)) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
          <LockIcon className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-lg font-semibold text-slate-900">Modification impossible</h1>
        <p className="mt-1 text-sm text-slate-500">Seuls un administrateur ou un superviseur peuvent modifier un chauffeur.</p>
        <Link to={detailHref} state={originState} className={`${BUTTON} mt-5 border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
          <ArrowLeftIcon className="h-4 w-4" />
          Retour à la fiche
        </Link>
      </div>
    );
  }

  const name = driverFullName(driver);

  return (
    <DriverForm
      key={driver.id}
      mode="edit"
      title={`Modifier ${name}`}
      description="Seuls les champs modifiés sont enregistrés. Le véhicule se change depuis la liste ou la fiche du chauffeur."
      breadcrumb={[{ label: 'Chauffeurs', to: listHref }, { label: name, to: detailHref }, { label: 'Modifier' }]}
      defaultValues={toFormValues(driver)}
      save={(changes) => updateDriver.mutateAsync({ id: driver.id, data: changes })}
      onSaved={(updated) => {
        if (updated) showToast(`Chauffeur « ${driverFullName(updated)} » modifié.`);
        navigate(detailHref, { state: originState });
      }}
      onLeave={goBack}
    />
  );
}
