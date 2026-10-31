import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import ClientForm from '../components/ClientForm';
import ClientNotFound from '../components/ClientNotFound';
import Loader from '../components/Loader';
import { ArrowLeftIcon } from '../components/icons';
import { useClient, useUpdateClient } from '../hooks/useClients';
import { useToast } from '../context/ToastContext';
import { isInternalPath, useOrigin, useReturnTo } from '../hooks/useReturnTo';
import { parseClientId } from '../utils/clientId';
import { formatPhone } from '../utils/phone';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${FOCUS_RING}`;

const TEXT_FIELDS = ['name', 'phone', 'phone_2', 'email', 'country', 'region', 'city', 'street', 'niu', 'rccm', 'cni_number'];

/**
 * Client de l'API → valeurs du formulaire : pas de null dans un champ texte, et
 * numéros affichés groupés (+237 6 99 00 11 22) comme partout dans l'application.
 */
function toFormValues(client) {
  const values = Object.fromEntries(TEXT_FIELDS.map((field) => [field, client[field] ?? '']));
  ['phone', 'phone_2'].forEach((field) => {
    if (values[field]) values[field] = formatPhone(values[field]);
  });
  return { ...values, type: client.type ?? 'client' };
}

export default function ClientEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();
  const validId = parseClientId(id);
  const { data: client, isLoading, isError, error, isFetchedAfterMount, refetch } = useClient(validId);
  const updateClient = useUpdateClient();

  // La fiche garde l'adresse de la liste d'origine (retour avec ses filtres).
  const detailHref = `/clients/${id}`;
  // Enregistré → fiche (son « Retour à la liste » garde la liste d'origine) ;
  // annulé → page déclencheur (liste ou fiche), sinon la fiche.
  const originState = { from: location.state?.from, fromState: location.state?.fromState };
  const showDetail = () => navigate(detailHref, { state: originState });
  const { goBack } = useReturnTo(detailHref);
  // Venu compléter le client au milieu d'une opération (émission d'une facture) : une fois
  // enregistré, on reprend cette opération là où on l'a laissée.
  const resumes = Boolean(location.state?.resume) && isInternalPath(location.state?.returnTo?.to);
  // Fil d'Ariane : la liste du module (filtres gardés si l'on vient d'elle), jamais une autre fiche.
  const { listHref } = useOrigin('/clients');

  const backLink = (
    <Link to="/clients" className={`${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
      <ArrowLeftIcon className="h-4 w-4" />
      Retour à la liste
    </Link>
  );

  if (!validId || (isError && error?.status === 404)) return <ClientNotFound backLink={backLink} />;

  if (isError) {
    return (
      <div className="mx-auto max-w-4xl rounded-xl border border-red-200 bg-red-50 p-6 text-center">
        <h1 className="text-lg font-semibold text-red-800">Impossible de charger ce client</h1>
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error?.message || 'Impossible de charger ce client.'}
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
  if (isLoading || !client || !isFetchedAfterMount) return <Loader inline label="Chargement du client…" />;

  return (
    <ClientForm
      key={client.id}
      mode="edit"
      title={`Modifier ${client.name}`}
      description={
        <>
          Code{' '}
          <span className="inline-flex rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-medium tabular-nums text-slate-700 ring-1 ring-inset ring-slate-200">
            {client.code}
          </span>{' '}
          · le code client n’est pas modifiable.
        </>
      }
      breadcrumb={[
        { label: 'Clients', to: listHref },
        { label: client.name, to: detailHref, state: originState },
        { label: 'Modifier' },
      ]}
      defaultValues={toFormValues(client)}
      save={(changes) => updateClient.mutateAsync({ id: client.id, data: changes })}
      onSaved={(updated) => {
        if (updated) showToast(`Client « ${updated.name} » modifié.`);
        if (resumes) goBack();
        else showDetail();
      }}
      onLeave={goBack}
    />
  );
}
