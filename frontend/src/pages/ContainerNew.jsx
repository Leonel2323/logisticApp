import { useNavigate, useSearchParams } from 'react-router-dom';
import ContainerForm, { EMPTY_CONTAINER } from '../components/ContainerForm';
import Loader from '../components/Loader';
import { useCreateContainer } from '../hooks/useContainers';
import { useBooking } from '../hooks/useBookings';
import { useToast } from '../context/ToastContext';
import { listOriginOf, useReturnTo } from '../hooks/useReturnTo';
import { readId } from '../utils/listParams';

const BREADCRUMB = [{ label: 'Conteneurs', to: '/containers' }, { label: 'Nouveau conteneur' }];

export default function ContainerNew() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const createContainer = useCreateContainer();
  // Annuler → page déclencheur (liste, fiche booking…) ; création réussie → fiche du conteneur.
  const { returnTo, goBack } = useReturnTo('/containers');

  // ?booking_id=<id> (ex. « Ajouter un conteneur » depuis /bookings/:id) : présélectionne
  // le booking s'il existe. Un id mal formé est traité comme introuvable sans appeler l'API.
  const [searchParams] = useSearchParams();
  const bookingParam = searchParams.get('booking_id');
  const requestedId = readId(bookingParam);
  const requested = useBooking(requestedId);
  // Valeurs initiales fixées une fois : on attend la réponse avant d'afficher le formulaire.
  if (requestedId && requested.isLoading) return <Loader inline label="Chargement du booking…" />;
  const preset = requested.data ? String(requested.data.id) : '';
  const bookingNotFound = Boolean(bookingParam) && !preset;

  return (
    <ContainerForm
      mode="create"
      title="Nouveau conteneur"
      description="Le conteneur est rattaché à un booking ; son numéro est enregistré en majuscules, sans espace ni tiret."
      breadcrumb={BREADCRUMB}
      defaultValues={{ ...EMPTY_CONTAINER, booking_id: preset }}
      bookingHint={bookingNotFound ? 'Booking introuvable' : undefined}
      save={(payload) => createContainer.mutateAsync(payload)}
      onSaved={(container) => {
        showToast(container?.container_number ? `Conteneur « ${container.container_number} » créé.` : 'Conteneur créé.');
        navigate(`/containers/${container.id}`, { state: { from: listOriginOf(returnTo, '/containers') } });
      }}
      onLeave={goBack}
    />
  );
}
