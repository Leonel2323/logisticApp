import { Controller } from 'react-hook-form';
import FormInput from './FormInput';
import FormSelect from './FormSelect';
import BookingSelect from './BookingSelect';
import ClientSelect from './ClientSelect';
import FormLayout from './form/FormLayout';
import FormSection from './form/FormSection';
import { ContainerIcon, DocumentIcon, PackageIcon } from './icons';
import { useEntityForm } from '../hooks/useEntityForm';
import {
  CONTAINER_CATEGORY_OPTIONS,
  CONTAINER_STATE_OPTIONS,
  CONTAINER_TYPE_OPTIONS,
  DEFAULT_CONTAINER_CATEGORY,
} from '../utils/containerTypes';
import { containerErrorField } from '../utils/containerApiErrors';
import { doualaLocalToISO } from '../utils/date';

/** Valeurs d'un formulaire vierge (création). Les ids sont en texte (listes de choix). */
export const EMPTY_CONTAINER = {
  container_number: '',
  type: '',
  state: '',
  category: DEFAULT_CONTAINER_CATEGORY,
  booking_id: '',
  client_id: '',
  merchandise: '',
  arrival_datetime: '',
};

// Libellés repris dans le récapitulatif des erreurs (ordre du formulaire).
const FIELD_LABELS = {
  container_number: 'Numéro de conteneur',
  type: 'Type',
  state: 'État',
  category: 'Catégorie',
  booking_id: 'Booking',
  client_id: 'Client',
  merchandise: 'Marchandise',
  arrival_datetime: "Date d'arrivée",
};

/** Numéro tel qu'il sera enregistré (même règle que le serveur) : majuscules, sans espace ni tiret. */
export function normalizeNumber(value) {
  return String(value ?? '').replace(/[\s-]/g, '').toUpperCase();
}

function validateNumber(value) {
  const number = normalizeNumber(value);
  if (!number) return 'Le numéro de conteneur est requis.';
  if (!/^[A-Z0-9]+$/.test(number)) return 'Le numéro de conteneur doit être alphanumérique.';
  if (number.length < 4) return 'Le numéro de conteneur doit contenir au moins 4 caractères.';
  return number.length <= 50 || 'Le numéro de conteneur ne doit pas dépasser 50 caractères.';
}

/** Valeur d'un champ → valeur de l'API (ids en nombre, texte vide → null, date à l'heure de Douala). */
function toApi(key, value) {
  if (key === 'container_number') return normalizeNumber(value);
  if (key === 'booking_id' || key === 'client_id') return value ? Number(value) : null;
  if (key === 'arrival_datetime') return doualaLocalToISO(value);
  if (key === 'merchandise') return value.trim() || null;
  return value;
}

/** Création : les champs facultatifs vides ne sont pas envoyés. */
function buildPayload(values) {
  const payload = {};
  Object.entries(values).forEach(([key, value]) => {
    const converted = toApi(key, value);
    if (converted !== null && converted !== '') payload[key] = converted;
  });
  return payload;
}

/** Modification : seuls les champs modifiés partent (PUT partiel) ; un champ vidé part à null. */
function buildChanges(values, dirtyFields) {
  const changes = {};
  Object.keys(dirtyFields).forEach((key) => {
    if (dirtyFields[key]) changes[key] = toApi(key, values[key]);
  });
  return Object.keys(changes).length > 0 ? changes : null;
}

const LABELS = {
  create: { submit: 'Créer le conteneur', saving: 'Création…', failure: 'Impossible de créer le conteneur.' },
  edit: { submit: 'Enregistrer les modifications', saving: 'Enregistrement…', failure: 'Impossible d’enregistrer les modifications.' },
};

/** Aide sous le numéro : aperçu de ce qui sera enregistré quand la saisie diffère. */
function numberHint(value) {
  const number = normalizeNumber(value);
  return number && number !== value.trim() ? (
    <>
      Sera enregistré : <span className="font-mono font-medium text-slate-700">{number}</span>
    </>
  ) : (
    'Tel qu’inscrit sur le conteneur, par exemple MSCU1234567.'
  );
}

/**
 * Formulaire conteneur, commun à la création et à la modification (ossature :
 * useEntityForm + FormLayout, comme ClientForm).
 *
 * @param {Object} props
 * @param {'create'|'edit'} props.mode
 * @param {string} props.title
 * @param {import('react').ReactNode} props.description
 * @param {{ label: string, to?: string }[]} props.breadcrumb - Dernier élément : la page courante.
 * @param {Object} [props.defaultValues=EMPTY_CONTAINER]
 * @param {string} [props.bookingHint] - Ex. « Booking introuvable » (lien de création périmé).
 * @param {string} [props.bookingFallbackLabel] - Libellé du booking choisi s'il ne peut être chargé (supprimé).
 * @param {(payload: Object) => Promise<Object>} props.save - Envoie le conteneur (mutateAsync).
 * @param {(container: Object|null) => void} props.onSaved - null : rien n'avait changé.
 * @param {() => void} props.onLeave - Annuler ou abandonner la saisie.
 */
export default function ContainerForm({
  mode,
  title,
  description,
  breadcrumb,
  defaultValues = EMPTY_CONTAINER,
  bookingHint,
  bookingFallbackLabel,
  save,
  onSaved,
  onLeave,
}) {
  const labels = LABELS[mode];
  const form = useEntityForm({
    defaultValues,
    fieldLabels: FIELD_LABELS,
    failureMessage: labels.failure,
    buildPayload: (values, { dirtyFields }) => (mode === 'create' ? buildPayload(values) : buildChanges(values, dirtyFields)),
    errorField: containerErrorField,
    save,
    onSaved,
    onLeave,
  });
  const {
    register,
    control,
    watch,
    formState: { errors },
  } = form.methods;
  const number = watch('container_number');

  return (
    <FormLayout
      form={form}
      title={title}
      description={description}
      breadcrumb={breadcrumb}
      legend="Informations du conteneur"
      submitLabel={labels.submit}
      savingLabel={labels.saving}
      leaveMessage="Les informations saisies pour ce conteneur seront perdues."
    >
      <FormSection
        id="identification"
        icon={<ContainerIcon className="h-5 w-5" />}
        title="Identification"
        description="Le numéro inscrit sur le conteneur, son type, son état et sa catégorie."
      >
        <div className="sm:col-span-2">
          <FormInput
            label="Numéro de conteneur"
            name="container_number"
            required
            autoFocus={mode === 'create'}
            placeholder="Ex : MSCU1234567"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={60}
            inputClassName="font-mono uppercase tracking-wide placeholder:font-sans placeholder:normal-case placeholder:tracking-normal"
            hint={numberHint(number)}
            register={register}
            error={errors.container_number}
            rules={{ validate: validateNumber }}
          />
        </div>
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
        <FormSelect
          label="Catégorie"
          name="category"
          required
          options={CONTAINER_CATEGORY_OPTIONS}
          register={register}
          error={errors.category}
          rules={{ required: 'La catégorie est requise.' }}
        />
      </FormSection>

      <FormSection
        id="rattachement"
        icon={<DocumentIcon className="h-5 w-5" />}
        title="Rattachement"
        description="Le booking dont le conteneur fait partie et, s’il diffère, le client concerné."
      >
        <div className="sm:col-span-2">
          <Controller
            name="booking_id"
            control={control}
            rules={{ required: 'Le booking est requis.' }}
            render={({ field, fieldState }) => (
              <BookingSelect
                required
                value={field.value}
                onChange={(next) => {
                  field.onChange(next ? String(next) : '');
                  field.onBlur();
                }}
                hint={bookingHint && !field.value ? bookingHint : undefined}
                fallbackLabel={bookingFallbackLabel}
                error={fieldState.error?.message}
              />
            )}
          />
        </div>
        <div className="sm:col-span-2">
          <Controller
            name="client_id"
            control={control}
            render={({ field, fieldState }) => (
              <ClientSelect
                value={field.value}
                onChange={(next) => {
                  field.onChange(next ? String(next) : '');
                  field.onBlur();
                }}
                hint="Facultatif : à renseigner si le conteneur concerne un autre client que celui du booking."
                error={fieldState.error?.message}
              />
            )}
          />
        </div>
      </FormSection>

      <FormSection
        id="cargaison"
        icon={<PackageIcon className="h-5 w-5" />}
        title="Marchandise et arrivée"
        description="Facultatif. L’heure d’arrivée est celle de Douala."
        last
      >
        <FormInput
          label="Marchandise"
          name="merchandise"
          placeholder="Ex : Cacao"
          maxLength={255}
          register={register}
          error={errors.merchandise}
          rules={{ maxLength: { value: 255, message: 'La marchandise ne doit pas dépasser 255 caractères.' } }}
        />
        <FormInput label="Date d'arrivée" name="arrival_datetime" type="datetime-local" register={register} error={errors.arrival_datetime} />
      </FormSection>
    </FormLayout>
  );
}
