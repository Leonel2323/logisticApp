import { Controller } from 'react-hook-form';
import FormInput from './FormInput';
import Combobox from './Combobox';
import ClientSelect from './ClientSelect';
import FormLayout from './form/FormLayout';
import FormSection from './form/FormSection';
import { CalendarIcon, DocumentIcon } from './icons';
import { useEntityForm } from '../hooks/useEntityForm';
import { useShippingCompanies } from '../hooks/useBookings';
import { bookingErrorField } from '../utils/bookingApiErrors';

/**
 * Valeurs d'un formulaire vierge (création). Pas de numéro : il est attribué par
 * le serveur à la création (BK0001, BK0002…) et ne se modifie pas ici.
 */
export const EMPTY_BOOKING = {
  shipping_company: '',
  client_id: '',
  start_date: '',
  end_date: '',
};

// Libellés repris dans le récapitulatif des erreurs (ordre du formulaire).
const FIELD_LABELS = {
  shipping_company: 'Compagnie maritime',
  client_id: 'Client',
  start_date: 'Date de début',
  end_date: 'Date de fin',
};

const END_BEFORE_START = 'La date de fin doit être postérieure ou égale à la date de début.';

const LABELS = {
  create: { submit: 'Créer le booking', saving: 'Création…', failure: 'Impossible de créer le booking.' },
  edit: { submit: 'Enregistrer les modifications', saving: 'Enregistrement…', failure: 'Impossible d’enregistrer les modifications.' },
};

/** Valeur telle que l'API l'attend (client en nombre, fin vide = null). */
function toApi(field, value) {
  const text = typeof value === 'string' ? value.trim() : value;
  if (field === 'client_id') return Number(text);
  if (field === 'end_date') return text || null;
  return text;
}

/** Création : tous les champs, sauf une date de fin vide. */
function buildPayload(values) {
  const payload = {};
  Object.keys(EMPTY_BOOKING).forEach((field) => {
    const value = toApi(field, values[field]);
    if (value !== null && value !== '') payload[field] = value;
  });
  return payload;
}

/** Modification : seuls les champs modifiés partent (PUT partiel). */
function buildChanges(values, dirtyFields) {
  const changes = {};
  Object.keys(dirtyFields).forEach((field) => {
    if (dirtyFields[field]) changes[field] = toApi(field, values[field]);
  });
  return Object.keys(changes).length > 0 ? changes : null;
}

/**
 * Formulaire booking, commun à la création et à la modification. Le statut
 * n'y figure pas : il est calculé à partir des conteneurs et des dates.
 *
 * @param {Object} props
 * @param {'create'|'edit'} props.mode
 * @param {string} props.title
 * @param {import('react').ReactNode} props.description
 * @param {{ label: string, to?: string }[]} props.breadcrumb
 * @param {Object} [props.defaultValues=EMPTY_BOOKING]
 * @param {(payload: Object) => Promise<Object>} props.save
 * @param {(booking: Object|null) => void} props.onSaved - null : rien n'avait changé.
 * @param {() => void} props.onLeave
 */
export default function BookingForm({ mode, title, description, breadcrumb, defaultValues = EMPTY_BOOKING, save, onSaved, onLeave }) {
  const labels = LABELS[mode];
  const { data: companies = [] } = useShippingCompanies();

  const form = useEntityForm({
    defaultValues,
    fieldLabels: FIELD_LABELS,
    failureMessage: labels.failure,
    buildPayload: (values, { dirtyFields }) => (mode === 'create' ? buildPayload(values) : buildChanges(values, dirtyFields)),
    errorField: bookingErrorField,
    save,
    onSaved,
    onLeave,
  });
  const {
    register,
    control,
    formState: { errors },
  } = form.methods;

  return (
    <FormLayout
      form={form}
      title={title}
      description={description}
      breadcrumb={breadcrumb}
      legend="Informations du booking"
      submitLabel={labels.submit}
      savingLabel={labels.saving}
      leaveMessage="Les informations saisies pour ce booking seront perdues."
    >
      <FormSection
        id="identification"
        icon={<DocumentIcon className="h-5 w-5" />}
        title="Réservation"
        description={
          mode === 'create'
            ? 'Le numéro de booking est attribué automatiquement (BK0001, BK0002…) à l’enregistrement.'
            : 'La compagnie maritime et le client concernés.'
        }
      >
        <div className="sm:col-span-2">
          <Controller
            name="shipping_company"
            control={control}
            rules={{
              required: 'La compagnie maritime est requise.',
              validate: (value) => {
                const text = value.trim();
                if (text.length < 2) return 'La compagnie maritime doit contenir au moins 2 caractères.';
                return text.length <= 100 || 'La compagnie maritime ne doit pas dépasser 100 caractères.';
              },
            }}
            render={({ field, fieldState }) => (
              <Combobox
                id="shipping_company"
                label="Compagnie maritime"
                required
                creatable
                autoFocus
                value={field.value}
                selectedLabel={field.value || null}
                options={companies.map((company) => ({ value: company, label: company }))}
                onChange={(next) => {
                  field.onChange(next);
                  field.onBlur();
                }}
                placeholder="Choisir ou saisir une compagnie…"
                hint="Choisissez une compagnie existante pour éviter les doublons (« MSC » / « Msc »)."
                error={fieldState.error?.message}
              />
            )}
          />
        </div>
        <div className="sm:col-span-2">
          <Controller
            name="client_id"
            control={control}
            rules={{ required: 'Le client est requis.' }}
            render={({ field, fieldState }) => (
              <ClientSelect
                required
                value={field.value}
                onChange={(next) => {
                  field.onChange(next ?? '');
                  field.onBlur();
                }}
                error={fieldState.error?.message}
              />
            )}
          />
        </div>
      </FormSection>

      <FormSection
        id="periode"
        icon={<CalendarIcon className="h-5 w-5" />}
        title="Période"
        description="Le booking passe « en retard » si des conteneurs restent à traiter après la date de fin."
        last
      >
        <FormInput
          label="Date de début"
          name="start_date"
          type="date"
          required
          register={register}
          error={errors.start_date}
          rules={{ required: 'La date de début est requise.', deps: ['end_date'] }}
        />
        <FormInput
          label="Date de fin"
          name="end_date"
          type="date"
          hint="Facultative : laissez vide si elle n'est pas encore connue."
          register={register}
          error={errors.end_date}
          rules={{
            validate: (value, values) => !value || !values.start_date || value >= values.start_date || END_BEFORE_START,
          }}
        />
      </FormSection>
    </FormLayout>
  );
}
