import { useState } from 'react';
import { Controller } from 'react-hook-form';
import FormInput from './FormInput';
import BookingDocumentImport from './BookingDocumentImport';
import Combobox from './Combobox';
import ClientSelect from './ClientSelect';
import FormLayout from './form/FormLayout';
import FormSection from './form/FormSection';
import { CalendarIcon, ContainerIcon, DocumentIcon } from './icons';
import { useEntityForm } from '../hooks/useEntityForm';
import { useShippingCompanies } from '../hooks/useBookings';
import { bookingErrorField } from '../utils/bookingApiErrors';
import { formatDate } from '../utils/date';

/**
 * Valeurs d'un formulaire vierge (création). Le numéro est celui de la compagnie maritime,
 * saisi par l'utilisateur : jamais attribué ni incrémenté par l'application.
 */
export const EMPTY_BOOKING = {
  booking_number: '',
  shipping_company: '',
  client_id: '',
  start_date: '',
  end_date: '',
  planned_quantity: '',
};

// Libellés repris dans le récapitulatif des erreurs (ordre du formulaire).
const FIELD_LABELS = {
  booking_number: 'N° de booking',
  shipping_company: 'Compagnie maritime',
  client_id: 'Client',
  start_date: 'Date de début',
  end_date: 'Date de fin',
  planned_quantity: 'Conteneurs prévus',
};

const END_BEFORE_START = 'La date de fin doit être postérieure ou égale à la date de début.';
// Mêmes règles que le serveur (constants/bookings.js).
const PLANNED_QUANTITY_MAX = 9999;
const BOOKING_NUMBER_PATTERN = /^[A-Z0-9][A-Z0-9/-]{1,49}$/;

/** Numéro tel qu'il sera enregistré : sans espace autour, en majuscules. */
export function normalizeBookingNumber(value) {
  return String(value ?? '').trim().toUpperCase();
}

function validateBookingNumber(value) {
  const number = normalizeBookingNumber(value);
  if (!number) return 'Le numéro de booking est requis.';
  if (number.length < 2) return 'Le numéro de booking doit contenir au moins 2 caractères.';
  if (number.length > 50) return 'Le numéro de booking ne doit pas dépasser 50 caractères.';
  return BOOKING_NUMBER_PATTERN.test(number) || 'Le numéro de booking ne peut contenir que des lettres, des chiffres, « - » et « / ».';
}

function validatePlannedQuantity(value) {
  const text = String(value ?? '').trim();
  if (!text) return 'Le nombre de conteneurs prévus est requis.';
  const number = Number(text);
  if (!Number.isInteger(number)) return 'Le nombre de conteneurs prévus doit être un nombre entier.';
  return (number >= 1 && number <= PLANNED_QUANTITY_MAX) || `Le nombre de conteneurs prévus doit être compris entre 1 et ${PLANNED_QUANTITY_MAX}.`;
}

const LABELS = {
  create: { submit: 'Créer le booking', saving: 'Création…', failure: 'Impossible de créer le booking.' },
  edit: { submit: 'Enregistrer les modifications', saving: 'Enregistrement…', failure: 'Impossible d’enregistrer les modifications.' },
};

/** Valeur telle que l'API l'attend (numéro en majuscules, nombres, fin vide = null). */
function toApi(field, value) {
  const text = typeof value === 'string' ? value.trim() : value;
  if (field === 'booking_number') return normalizeBookingNumber(text);
  if (field === 'client_id' || field === 'planned_quantity') return Number(text);
  if (field === 'end_date') return text || null;
  return text;
}

/** Création : tous les champs (tous obligatoires). */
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
 * @param {{ label: string, to?: string, state?: Object }[]} props.breadcrumb
 * @param {Object} [props.defaultValues=EMPTY_BOOKING]
 * @param {(payload: Object) => Promise<Object>} props.save
 * @param {(booking: Object|null) => void} props.onSaved - null : rien n'avait changé.
 * @param {() => void} props.onLeave
 * @param {Object} [props.draft] - Création : brouillon « Continuer plus tard » (useFormDraft).
 * @param {number} [props.attachedCount=0] - Modification : conteneurs déjà rattachés (une
 *   quantité prévue plus basse est signalée, jamais corrigée en détachant des conteneurs).
 */
export default function BookingForm({ mode, title, description, breadcrumb, defaultValues = EMPTY_BOOKING, save, onSaved, onLeave, draft, attachedCount = 0 }) {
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
    draft,
  });
  const {
    register,
    control,
    watch,
    getValues,
    setValue,
    formState: { errors },
  } = form.methods;
  const planned = Number(watch('planned_quantity'));

  // Champs pré-remplis par un document, avec la valeur reprise : « à vérifier » tant que
  // l'utilisateur ne l'a pas changée.
  const [imported, setImported] = useState({});
  const values = watch();
  const toCheck = (field) => field in imported && String(values[field] ?? '') === imported[field];
  const hintFor = (field, hint) => (toCheck(field) ? 'Repris du document : vérifiez cette valeur.' : hint);

  /**
   * Pré-remplit les champs encore vides avec les valeurs lues dans un document. Une saisie
   * existante n'est jamais écrasée (elle est signalée si le document dit autre chose).
   */
  function applyDocument(result) {
    const shown = (field, value) => {
      if (field === 'client_id') return result.client?.name ?? `Client #${value}`;
      if (field.endsWith('_date')) return formatDate(value);
      return String(value);
    };
    const filled = [];
    const kept = [];
    const next = {};
    Object.entries(result.fields ?? {}).forEach(([field, raw]) => {
      if (!(field in FIELD_LABELS)) return;
      const value = field === 'client_id' ? raw : String(raw);
      const current = getValues(field);
      const isEmpty = current === '' || current === null || current === undefined;
      if (!isEmpty) {
        if (String(current) !== String(value)) kept.push({ field, label: FIELD_LABELS[field], value: shown(field, raw) });
        return;
      }
      setValue(field, value, { shouldDirty: true });
      next[field] = String(value);
      filled.push({ field, label: FIELD_LABELS[field], value: shown(field, raw) });
    });
    setImported((previous) => ({ ...previous, ...next }));
    const missing = Object.keys(FIELD_LABELS)
      .filter((field) => {
        const value = getValues(field);
        return value === '' || value === null || value === undefined;
      })
      .map((field) => ({ field, label: FIELD_LABELS[field] }));
    return { filled, kept, missing };
  }
  const belowAttached = Number.isInteger(planned) && planned > 0 && planned < attachedCount;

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
      subject="ce booking"
    >
      {mode === 'create' && (
        <div className="px-4 pt-4 sm:px-6 sm:pt-6">
          <BookingDocumentImport onApply={applyDocument} onFocusField={form.focusField} />
        </div>
      )}

      <FormSection
        id="identification"
        icon={<DocumentIcon className="h-5 w-5" />}
        title="Réservation"
        description="Le numéro figure sur la confirmation de la compagnie maritime ; il n’est jamais attribué automatiquement."
      >
        <div className="sm:col-span-2">
          <FormInput
            label="N° de booking"
            name="booking_number"
            required
            autoFocus={mode === 'create'}
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={50}
            inputClassName="font-mono uppercase tracking-wide"
            placeholder="Ex. ZU1400003"
            hint={hintFor(
              'booking_number',
              mode === 'create'
                ? 'Saisissez-le exactement comme sur le document de la compagnie (lettres, chiffres, « - » et « / »).'
                : 'Ne le modifiez que pour corriger une erreur de saisie.'
            )}
            register={register}
            error={errors.booking_number}
            rules={{ validate: validateBookingNumber }}
          />
        </div>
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
                value={field.value}
                selectedLabel={field.value || null}
                options={companies.map((company) => ({ value: company, label: company }))}
                onChange={(next) => {
                  field.onChange(next);
                  field.onBlur();
                }}
                placeholder="Choisir ou saisir une compagnie…"
                hint={hintFor('shipping_company', 'Choisissez une compagnie existante pour éviter les doublons (« MSC » / « Msc »).')}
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
                hint={hintFor('client_id')}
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
        description="Le booking passe « en retard » si des conteneurs restent à enlever après la date de fin."
      >
        <FormInput
          label="Date de début"
          name="start_date"
          type="date"
          required
          hint={hintFor('start_date')}
          register={register}
          error={errors.start_date}
          rules={{ required: 'La date de début est requise.', deps: ['end_date'] }}
        />
        <FormInput
          label="Date de fin"
          name="end_date"
          type="date"
          required
          hint={hintFor(
            'end_date',
            mode === 'create'
              ? 'Obligatoire pour valider le booking. Pas encore connue ? Enregistrez un brouillon.'
              : 'Obligatoire : une date de fin ne peut pas être effacée.'
          )}
          register={register}
          error={errors.end_date}
          rules={{
            validate: (value, values) => {
              if (!value) return 'La date de fin est requise.';
              return !values.start_date || value >= values.start_date || END_BEFORE_START;
            },
          }}
        />
      </FormSection>

      <FormSection
        id="volume"
        icon={<ContainerIcon className="h-5 w-5" />}
        title="Volume"
        description="Nombre de conteneurs réservés auprès de la compagnie (QTE_BK) ; les quantités enlevées et restantes sont calculées ensuite."
        last
      >
        <div className="flex flex-col gap-2">
          <FormInput
            label="Conteneurs prévus"
            name="planned_quantity"
            type="number"
            inputMode="numeric"
            required
            min="1"
            max={String(PLANNED_QUANTITY_MAX)}
            inputClassName="tabular-nums"
            hint={hintFor(
              'planned_quantity',
              mode === 'edit' && attachedCount > 0 ? `${attachedCount} conteneur${attachedCount > 1 ? 's' : ''} déjà rattaché${attachedCount > 1 ? 's' : ''}.` : undefined
            )}
            register={register}
            error={errors.planned_quantity}
            rules={{ validate: validatePlannedQuantity }}
          />
          {belowAttached && !errors.planned_quantity && (
            <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-inset ring-amber-600/20">
              Moins que les {attachedCount} conteneurs déjà rattachés : l’écart sera signalé sur la fiche, aucun conteneur ne sera détaché.
            </p>
          )}
        </div>
      </FormSection>
    </FormLayout>
  );
}
