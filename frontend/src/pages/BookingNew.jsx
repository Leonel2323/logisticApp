import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import BookingForm, { EMPTY_BOOKING } from '../components/BookingForm';
import DraftFrame from '../components/form/DraftFrame';
import { useCreateBooking } from '../hooks/useBookings';
import { useFormDraft } from '../hooks/useDrafts';
import { useToast } from '../context/ToastContext';
import { readId } from '../utils/listParams';
import { listOriginOf, useReturnTo } from '../hooks/useReturnTo';

const BREADCRUMB = [{ label: 'Bookings', to: '/bookings' }, { label: 'Nouveau booking' }];

const DESCRIPTION =
  'Informations incomplètes ? Enregistrez un brouillon et terminez plus tard. Le statut (en cours, en retard, clôturé) est calculé automatiquement à partir des conteneurs et des dates.';

/**
 * Valeurs lues dans un PDF de booking (page d'import) : seuls les champs du formulaire, en texte ;
 * le serveur reste juge à la création.
 */
function prefillValues(prefill) {
  if (!prefill || typeof prefill !== 'object') return {};
  return Object.fromEntries(
    Object.keys(EMPTY_BOOKING)
      .filter((field) => prefill[field] !== undefined && prefill[field] !== null && prefill[field] !== '')
      .map((field) => [field, field === 'client_id' ? Number(prefill[field]) : String(prefill[field])])
  );
}

export default function BookingNew() {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();
  const createBooking = useCreateBooking();
  // Annuler → page déclencheur (ex. fiche client) ; création réussie → fiche du booking.
  const { returnTo, goBack } = useReturnTo('/bookings');
  // ?client_id=<id> (depuis la fiche d'un client) : client présélectionné.
  const [searchParams] = useSearchParams();
  const clientId = readId(searchParams.get('client_id'));
  // Brouillon repris (?brouillon=<id>) ou nouvelle saisie.
  // Depuis la page d'import : valeurs lues dans le PDF, à vérifier avant la création.
  const prefill = prefillValues(location.state?.prefill);
  const prefillSource = typeof location.state?.prefillSource === 'string' ? location.state.prefillSource : null;
  const draft = useFormDraft('bookings', { ...EMPTY_BOOKING, client_id: clientId ? Number(clientId) : '', ...prefill });

  return (
    <DraftFrame draft={draft}>
      <BookingForm
        key={draft.resumedId ?? 'nouveau'}
        mode="create"
        title="Nouveau booking"
        description={
          prefillSource && Object.keys(prefill).length > 0
            ? `Valeurs lues dans « ${prefillSource} » : vérifiez-les et complétez les champs vides, puis créez le booking.`
            : DESCRIPTION
        }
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
