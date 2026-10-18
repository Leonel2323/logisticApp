import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import ContainerForm from '../components/ContainerForm';
import ContainerNotFound from '../components/ContainerNotFound';
import Loader from '../components/Loader';
import { ArrowLeftIcon, LockIcon } from '../components/icons';
import { useContainer, useUpdateContainer } from '../hooks/useContainers';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useReturnTo } from '../hooks/useReturnTo';
import { canEditContainer } from '../utils/containerAccess';
import { DEFAULT_CONTAINER_CATEGORY } from '../utils/containerTypes';
import { isoToDoualaLocal } from '../utils/date';
import { readId } from '../utils/listParams';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${FOCUS_RING}`;

/** Liste des conteneurs d'origine (filtres compris), sinon la liste complète ; jamais une adresse externe. */
function listOrigin(from) {
  return typeof from === 'string' && /^\/containers(\?|$)/.test(from) ? from : '/containers';
}

/** Conteneur de l'API → valeurs du formulaire : pas de null, ids en texte, arrivée à l'heure de Douala. */
function toFormValues(container) {
  return {
    container_number: container.container_number ?? '',
    type: container.type ?? '',
    state: container.state ?? '',
    category: container.category ?? DEFAULT_CONTAINER_CATEGORY,
    booking_id: container.booking_id ? String(container.booking_id) : '',
    client_id: container.client_id ? String(container.client_id) : '',
    consignee_client_id: container.consignee_client_id ? String(container.consignee_client_id) : '',
    merchandise: container.merchandise ?? '',
    arrival_datetime: isoToDoualaLocal(container.arrival_datetime),
  };
}

export default function ContainerEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { can, user } = useAuth();
  const { showToast } = useToast();
  const validId = readId(id);
  const { data: container, isLoading, isError, error, isFetchedAfterMount, refetch } = useContainer(validId);
  const updateContainer = useUpdateContainer();

  const detailHref = `/containers/${id}`;
  const listHref = listOrigin(location.state?.from);
  // Enregistré → fiche (son « Retour à la liste » garde la liste d'origine) ;
  // annulé → page déclencheur (liste ou fiche), sinon la fiche.
  const originState = { from: location.state?.from, fromState: location.state?.fromState };
  const showDetail = () => navigate(detailHref, { state: originState });
  const { goBack } = useReturnTo(detailHref);

  const backLink = (
    <Link to={listHref} className={`${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
      <ArrowLeftIcon className="h-4 w-4" />
      Retour à la liste
    </Link>
  );

  if (!validId || (isError && error?.status === 404)) return <ContainerNotFound backLink={backLink} />;

  if (isError) {
    return (
      <div className="mx-auto max-w-4xl rounded-xl border border-red-200 bg-red-50 p-6 text-center">
        <h1 className="text-lg font-semibold text-red-800">Impossible de charger ce conteneur</h1>
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error?.message || 'Impossible de charger ce conteneur.'}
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

  // Le formulaire n'est pré-rempli qu'une fois, avec des données fraîches : une
  // version en cache pourrait être périmée et écraserait des changements récents.
  if (isLoading || !container || !isFetchedAfterMount) return <Loader inline label="Chargement du conteneur…" />;

  // Même règle que le serveur : on explique plutôt que de laisser échouer l'envoi (403).
  if (!canEditContainer(can, user, container)) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
          <LockIcon className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-lg font-semibold text-slate-900">Modification impossible</h1>
        <p className="mt-1 text-sm text-slate-500">
          {container.is_processed
            ? 'Ce conteneur est déjà traité : seuls un administrateur ou un superviseur peuvent le modifier.'
            : 'Vous ne pouvez modifier que les conteneurs que vous avez créés.'}
        </p>
        <Link to={detailHref} state={originState} className={`${BUTTON} mt-5 border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
          <ArrowLeftIcon className="h-4 w-4" />
          Retour à la fiche
        </Link>
      </div>
    );
  }

  const number = container.container_number;

  return (
    <ContainerForm
      key={container.id}
      mode="edit"
      title={`Modifier ${number}`}
      description={
        container.is_processed
          ? 'Conteneur déjà traité : son historique de mouvements n’est pas modifié.'
          : 'Seuls les champs modifiés sont enregistrés.'
      }
      breadcrumb={[
        { label: 'Conteneurs', to: listHref },
        { label: number, to: detailHref },
        { label: 'Modifier' },
      ]}
      defaultValues={toFormValues(container)}
      bookingFallbackLabel={container.booking?.deleted_at ? `${container.booking.booking_number} (supprimé)` : undefined}
      save={(changes) => updateContainer.mutateAsync({ id: container.id, data: changes })}
      onSaved={(updated) => {
        if (updated) showToast(`Conteneur « ${updated.container_number} » modifié.`);
        showDetail();
      }}
      onLeave={goBack}
    />
  );
}
