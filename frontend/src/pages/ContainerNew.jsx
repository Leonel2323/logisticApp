import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import FormInput from '../components/FormInput';
import FormSelect from '../components/FormSelect';
import BookingSelect from '../components/BookingSelect';
import ClientSelect from '../components/ClientSelect';
import { useCreateContainer } from '../hooks/useContainers';
import { useBooking } from '../hooks/useBookings';
import { useReturnTo } from '../hooks/useReturnTo';
import { useToast } from '../context/ToastContext';
import {
  CONTAINER_CATEGORY_OPTIONS,
  CONTAINER_STATE_OPTIONS,
  CONTAINER_TYPE_OPTIONS,
  DEFAULT_CONTAINER_CATEGORY,
} from '../utils/containerTypes';
import { containerErrorField } from '../utils/containerApiErrors';
import { doualaLocalToISO } from '../utils/date';

export default function ContainerNew() {
  const navigate = useNavigate();
  // Annuler → page déclencheur (ex. fiche booking) ; création réussie → liste des conteneurs.
  const { returnTo } = useReturnTo('/containers');
  const [submitError, setSubmitError] = useState(null);
  const createContainer = useCreateContainer();
  const { showToast } = useToast();

  // ?booking_id=<id> (ex. depuis /bookings/:id) : présélectionne le booking s'il
  // existe. Un id mal formé est traité comme introuvable sans appeler l'API.
  const [searchParams] = useSearchParams();
  const bookingIdParam = searchParams.get('booking_id');
  const requestedBookingId = /^[1-9]\d*$/.test(bookingIdParam ?? '') ? bookingIdParam : null;
  const requestedBooking = useBooking(requestedBookingId);
  const requestedBookingData = requestedBooking.data;
  const bookingNotFound =
    Boolean(bookingIdParam) && (!requestedBookingId || requestedBooking.error?.status === 404);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    getValues,
    setError,
    formState: { errors },
  } = useForm({
    defaultValues: {
      container_number: '',
      type: '',
      state: '',
      category: DEFAULT_CONTAINER_CATEGORY,
      merchandise: '',
      booking_id: '',
      client_id: '',
      arrival_datetime: '',
    },
  });

  useEffect(() => {
    if (requestedBookingData && !getValues('booking_id')) {
      setValue('booking_id', requestedBookingData.id);
    }
  }, [requestedBookingData, getValues, setValue]);

  function onSubmit(values) {
    setSubmitError(null);

    const payload = {
      container_number: values.container_number.trim(),
      type: values.type,
      state: values.state,
      category: values.category,
      merchandise: values.merchandise.trim() || null,
      booking_id: Number(values.booking_id),
      client_id: values.client_id ? Number(values.client_id) : null,
      // Saisie lue à l'heure de Douala, quel que soit le fuseau du navigateur.
      arrival_datetime: doualaLocalToISO(values.arrival_datetime),
    };

    createContainer.mutate(payload, {
      onSuccess: (container) => {
        showToast(container?.container_number ? `Conteneur « ${container.container_number} » créé.` : 'Conteneur créé.');
        navigate('/containers');
      },
      // Une erreur qui vise un champ s'affiche sous ce champ ; sinon en haut du formulaire.
      onError: (err) => {
        const field = containerErrorField(err.message);
        if (field) setError(field, { type: 'server', message: err.message }, { shouldFocus: true });
        else setSubmitError(err.message || 'Impossible de créer le conteneur.');
      },
    });
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-800">Nouveau conteneur</h1>
        <Link
          to={returnTo.to}
          state={returnTo.state}
          className="flex min-h-11 items-center rounded border border-slate-300 px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          Annuler
        </Link>
      </div>

      <form
        onSubmit={handleSubmit(onSubmit)}
        className="mt-6 space-y-4 rounded-lg border border-slate-200 bg-white p-6"
      >
        {submitError && (
          <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">
            {submitError}
          </p>
        )}

        <FormInput
          label="Numéro de conteneur"
          name="container_number"
          required
          placeholder="Ex : MSCU1234567"
          register={register}
          error={errors.container_number}
          rules={{
            required: 'Le numéro de conteneur est requis.',
            pattern: { value: /^[A-Za-z0-9]+$/, message: 'Le numéro de conteneur doit être alphanumérique.' },
            minLength: { value: 4, message: 'Le numéro de conteneur doit contenir au moins 4 caractères.' },
            maxLength: { value: 50, message: 'Le numéro de conteneur ne doit pas dépasser 50 caractères.' },
          }}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <FormSelect
            label="Type"
            name="type"
            required
            placeholder="Sélectionner un type"
            options={CONTAINER_TYPE_OPTIONS}
            register={register}
            error={errors.type}
            rules={{ required: 'Le type est requis.' }}
          />

          <FormSelect
            label="État"
            name="state"
            required
            placeholder="Sélectionner un état"
            options={CONTAINER_STATE_OPTIONS}
            register={register}
            error={errors.state}
            rules={{ required: "L'état est requis." }}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormSelect
            label="Catégorie"
            name="category"
            options={CONTAINER_CATEGORY_OPTIONS}
            register={register}
            error={errors.category}
          />

          <FormInput
            label="Marchandise"
            name="merchandise"
            placeholder="Ex : Pièces détachées"
            register={register}
            error={errors.merchandise}
            rules={{ maxLength: { value: 255, message: 'La marchandise ne doit pas dépasser 255 caractères.' } }}
          />
        </div>

        <Controller
          control={control}
          name="booking_id"
          rules={{ required: 'Le booking est requis.' }}
          render={({ field, fieldState }) => (
            <BookingSelect
              value={field.value}
              onChange={field.onChange}
              error={fieldState.error?.message}
              hint={bookingNotFound && !field.value ? 'Booking introuvable' : undefined}
            />
          )}
        />

        <Controller
          control={control}
          name="client_id"
          render={({ field, fieldState }) => (
            <ClientSelect value={field.value} onChange={field.onChange} error={fieldState.error?.message} />
          )}
        />

        <FormInput
          label="Date d'arrivée"
          name="arrival_datetime"
          type="datetime-local"
          register={register}
          error={errors.arrival_datetime}
        />

        <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:justify-end">
          <Link
            to={returnTo.to}
            state={returnTo.state}
            className="flex min-h-11 items-center justify-center rounded border border-slate-300 px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:order-1"
          >
            Annuler
          </Link>
          <button
            type="submit"
            disabled={createContainer.isPending}
            className="flex min-h-11 items-center justify-center gap-2 rounded bg-slate-900 px-4 text-sm font-medium text-white transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-60 sm:order-2"
          >
            {createContainer.isPending && (
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                aria-hidden="true"
              />
            )}
            {createContainer.isPending ? 'Création...' : 'Créer le conteneur'}
          </button>
        </div>
      </form>
    </div>
  );
}
