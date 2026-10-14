import { useNavigate, useSearchParams } from 'react-router-dom';
import BookingForm, { EMPTY_BOOKING } from '../components/BookingForm';
import { useCreateBooking } from '../hooks/useBookings';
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

  return (
    <BookingForm
      mode="create"
      title="Nouveau booking"
      description="Le statut (en cours, en retard, clôturé) est calculé automatiquement à partir des conteneurs et des dates."
      breadcrumb={BREADCRUMB}
      defaultValues={{ ...EMPTY_BOOKING, client_id: clientId ? Number(clientId) : '' }}
      save={(payload) => createBooking.mutateAsync(payload)}
      onSaved={(booking) => {
        showToast(`Booking « ${booking.booking_number} » créé.`);
        navigate(`/bookings/${booking.id}`, { state: { from: listOriginOf(returnTo, '/bookings') } });
      }}
      onLeave={goBack}
    />
  );
}
