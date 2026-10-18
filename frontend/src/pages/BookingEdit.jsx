import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import BookingForm from '../components/BookingForm';
import NotFound from '../components/NotFound';
import Loader from '../components/Loader';
import { ArrowLeftIcon } from '../components/icons';
import { useBooking, useUpdateBooking } from '../hooks/useBookings';
import { useToast } from '../context/ToastContext';
import { useOrigin, useReturnTo } from '../hooks/useReturnTo';
import { readId } from '../utils/listParams';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${FOCUS_RING}`;

/** Booking de l'API → valeurs du formulaire (pas de null dans un champ). */
function toFormValues(booking) {
  return {
    booking_number: booking.booking_number ?? '',
    shipping_company: booking.shipping_company ?? '',
    client_id: booking.client_id ?? '',
    start_date: booking.start_date ?? '',
    end_date: booking.end_date ?? '',
    planned_quantity: booking.planned_quantity == null ? '' : String(booking.planned_quantity),
  };
}

export default function BookingEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();
  const validId = readId(id);
  const { data: booking, isLoading, isError, error, isFetchedAfterMount, refetch } = useBooking(validId);
  const updateBooking = useUpdateBooking();

  // La fiche garde l'adresse de la liste d'origine (retour avec ses filtres).
  const detailHref = `/bookings/${id}`;
  // Enregistré → fiche (son « Retour à la liste » garde la liste d'origine) ;
  // annulé → page déclencheur (liste ou fiche), sinon la fiche.
  const originState = { from: location.state?.from, fromState: location.state?.fromState };
  const showDetail = () => navigate(detailHref, { state: originState });
  const { goBack } = useReturnTo(detailHref);
  // Fil d'Ariane : la liste du module (filtres gardés si l'on vient d'elle), jamais une autre fiche.
  const { listHref } = useOrigin('/bookings');

  const backLink = (
    <Link to="/bookings" className={`${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
      <ArrowLeftIcon className="h-4 w-4" />
      Retour à la liste
    </Link>
  );

  if (!validId || (isError && error?.status === 404)) {
    return <NotFound title="Booking introuvable" message="Ce booking n'existe pas ou a été supprimé." backLink={backLink} />;
  }

  if (isError) {
    return (
      <div className="mx-auto max-w-4xl rounded-xl border border-red-200 bg-red-50 p-6 text-center">
        <h1 className="text-lg font-semibold text-red-800">Impossible de charger ce booking</h1>
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error?.message || 'Impossible de charger ce booking.'}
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

  // Pré-rempli une seule fois, avec des données fraîches : une version en cache
  // pourrait être périmée et écraserait des changements récents.
  if (isLoading || !booking || !isFetchedAfterMount) return <Loader inline label="Chargement du booking…" />;

  return (
    <BookingForm
      key={booking.id}
      mode="edit"
      title={`Modifier ${booking.booking_number}`}
      description={
        <>
          N°{' '}
          <span className="inline-flex rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-medium tabular-nums text-slate-700 ring-1 ring-inset ring-slate-200">
            {booking.booking_number}
          </span>{' '}
          · le statut est recalculé à l’enregistrement.
        </>
      }
      breadcrumb={[
        { label: 'Bookings', to: listHref },
        { label: booking.booking_number, to: detailHref, state: originState },
        { label: 'Modifier' },
      ]}
      defaultValues={toFormValues(booking)}
      attachedCount={Number(booking.attached_count ?? booking.containers?.length ?? 0)}
      save={(changes) => updateBooking.mutateAsync({ id: booking.id, data: changes })}
      onSaved={(updated) => {
        if (updated) showToast(`Booking « ${updated.booking_number} » modifié.`);
        showDetail();
      }}
      onLeave={goBack}
    />
  );
}
