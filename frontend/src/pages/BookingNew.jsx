import { useNavigate, useSearchParams } from 'react-router-dom';
import BookingForm, { EMPTY_BOOKING } from '../components/BookingForm';
import DraftFrame from '../components/form/DraftFrame';
import { useCreateBooking } from '../hooks/useBookings';
import { useFormDraft } from '../hooks/useDrafts';
import { useToast } from '../context/ToastContext';
import { readId } from '../utils/listParams';
import { listOriginOf, useReturnTo } from '../hooks/useReturnTo';

const BREADCRUMB = [{ label: 'Bookings', to: '/bookings' }, { label: 'Nouveau booking' }];

export default function BookingNew() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const createBooking = useCreateBooking();
  // Annuler → page déclencheur (ex. fiche client) ; création réussie → fiche du booking.
  const { returnTo, goBack } = useReturnTo('/bookings');
  // ?client_id=<id> (depuis la fiche d'un client) : client présélectionné.
  const [searchParams] = useSearchParams();
  const clientId = readId(searchParams.get('client_id'));
  // Brouillon repris (?brouillon=<id>) ou nouvelle saisie.
  const draft = useFormDraft('bookings', { ...EMPTY_BOOKING, client_id: clientId ? Number(clientId) : '' });

  return (
    <DraftFrame draft={draft}>
      <BookingForm
        key={draft.resumedId ?? 'nouveau'}
        mode="create"
        title="Nouveau booking"
        description="Informations incomplètes ? Enregistrez un brouillon et terminez plus tard. Le statut (en cours, en retard, clôturé) est calculé automatiquement à partir des conteneurs et des dates."
        breadcrumb={BREADCRUMB}
        defaultValues={draft.values}
        draft={draft.config}
        save={(payload) => createBooking.mutateAsync(payload)}
        onSaved={(booking) => {
          showToast(`Booking « ${booking.booking_number} » créé.`);
          navigate(`/bookings/${booking.id}`, { state: { from: listOriginOf(returnTo, '/bookings') } });
        }}
        onLeave={goBack}
      />
    </DraftFrame>
  );
}
