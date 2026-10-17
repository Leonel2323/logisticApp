import { Controller } from 'react-hook-form';
import FormInput from './FormInput';
import FormSelect from './FormSelect';
import Combobox from './Combobox';
import FormLayout from './form/FormLayout';
import FormSection from './form/FormSection';
import { GaugeIcon, TruckIcon, UserIcon } from './icons';
import { useEntityForm } from '../hooks/useEntityForm';
import { driverName, useDrivers } from '../hooks/useDrivers';
import {
  DEFAULT_VEHICLE_STATUS,
  VEHICLE_STATUS_OPTIONS,
  VEHICLE_TYPE_OPTIONS,
  VEHICLE_YEAR_MIN,
  formatMileage,
  maxVehicleYear,
} from '../utils/vehicleTypes';
import { vehicleErrorField } from '../utils/vehicleApiErrors';
import { formatPhone } from '../utils/phone';

const INT_MAX = 2147483647;

/** Valeurs d'un formulaire vierge (création). Les nombres et les ids sont en texte (champs). */
export const EMPTY_VEHICLE = {
  plate_number: '',
  type: '',
  status: DEFAULT_VEHICLE_STATUS,
  brand: '',
  model: '',
  year: '',
  mileage: '',
  driver_id: '',
};

// Libellés repris dans le récapitulatif des erreurs (ordre du formulaire).
const FIELD_LABELS = {
  plate_number: 'Immatriculation',
  type: 'Type',
  status: 'Statut',
  brand: 'Marque',
  model: 'Modèle',
  year: 'Année de mise en circulation',
  mileage: 'Kilométrage',
  driver_id: 'Chauffeur',
};

/** Plaque telle qu'elle sera enregistrée (même règle que le serveur) : majuscules, sans espace ni tiret. */
export function normalizePlate(value) {
  return String(value ?? '').replace(/[\s-]/g, '').toUpperCase();
}

/** Kilométrage saisi « 250 000 » ou « 250000 » → chiffres seuls. */
const mileageDigits = (value) => String(value ?? '').replace(/\s/g, '');

function validatePlate(value) {
  const plate = normalizePlate(value);
  if (!plate) return "L'immatriculation est requise.";
  if (!/^[A-Z0-9]+$/.test(plate)) return "L'immatriculation ne doit contenir que des lettres et des chiffres (espaces et tirets acceptés).";
  if (plate.length < 4) return "L'immatriculation doit contenir au moins 4 lettres ou chiffres.";
  return plate.length <= 50 || "L'immatriculation ne doit pas dépasser 50 caractères.";
}

function validateYear(value) {
  const text = String(value ?? '').trim();
  if (!text) return true;
  const max = maxVehicleYear();
  if (!/^\d{4}$/.test(text) || Number(text) < VEHICLE_YEAR_MIN || Number(text) > max) {
    return `L'année doit être comprise entre ${VEHICLE_YEAR_MIN} et ${max}.`;
  }
  return true;
}

function validateMileage(value) {
  const digits = mileageDigits(value);
  if (!digits) return true;
  if (!/^\d+$/.test(digits)) return 'Le kilométrage doit être un nombre entier de kilomètres (ex. 250 000).';
  return Number(digits) <= INT_MAX || 'Le kilométrage est trop grand.';
}

/** Valeur d'un champ → valeur de l'API (nombres, texte vide → null, plaque normalisée). */
function toApi(key, value) {
  if (key === 'plate_number') return normalizePlate(value);
  if (key === 'brand' || key === 'model') return value.trim() || null;
  if (key === 'year') return value.trim() ? Number(value.trim()) : null;
  if (key === 'mileage') return mileageDigits(value) ? Number(mileageDigits(value)) : null;
  if (key === 'driver_id') return value ? Number(value) : null;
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

/**
 * Modification : seuls les champs réellement modifiés partent (PUT partiel) ; un champ vidé
 * part à null. Une saisie qui revient à la valeur enregistrée (« trsr lt-0018 » pour
 * TRSRLT0018, « 250 000 » pour 250000) n'est pas un changement. Le chauffeur ne change pas ici.
 */
function buildChanges(values, dirtyFields, defaults) {
  const changes = {};
  Object.keys(dirtyFields).forEach((key) => {
    if (!dirtyFields[key] || key === 'driver_id') return;
    const next = toApi(key, values[key]);
    if (next !== toApi(key, defaults[key] ?? '')) changes[key] = next;
  });
  return Object.keys(changes).length > 0 ? changes : null;
}

const LABELS = {
  create: { submit: 'Créer le véhicule', saving: 'Création…', failure: 'Impossible de créer le véhicule.' },
  edit: { submit: 'Enregistrer les modifications', saving: 'Enregistrement…', failure: 'Impossible d’enregistrer les modifications.' },
};

/** Aide sous la plaque : aperçu de ce qui sera enregistré quand la saisie diffère. */
function plateHint(value) {
  const plate = normalizePlate(value);
  return plate && plate !== value.trim() ? (
    <>
      Sera enregistrée : <span className="font-mono font-medium text-slate-700">{plate}</span>
    </>
  ) : (
    'Telle qu’inscrite sur le véhicule, par exemple TRSRLT0018.'
  );
}

function mileageHint(value) {
  const digits = mileageDigits(value);
  return /^\d+$/.test(digits) ? `Sera enregistré : ${formatMileage(Number(digits))}` : 'Relevé du compteur, en kilomètres.';
}

/**
 * Formulaire véhicule, commun à la création et à la modification (ossature : useEntityForm +
 * FormLayout, comme ClientForm). Le chauffeur se choisit à la création ; ensuite, il change
 * depuis la fiche (affectation tracée au journal).
 *
 * @param {Object} props
 * @param {'create'|'edit'} props.mode
 * @param {string} props.title
 * @param {import('react').ReactNode} props.description
 * @param {{ label: string, to?: string }[]} props.breadcrumb - Dernier élément : la page courante.
 * @param {Object} [props.defaultValues=EMPTY_VEHICLE]
 * @param {(payload: Object) => Promise<Object>} props.save - Envoie le véhicule (mutateAsync).
 * @param {(vehicle: Object|null) => void} props.onSaved - null : rien n'avait changé.
 * @param {() => void} props.onLeave - Annuler ou abandonner la saisie.
 * @param {Object} [props.draft] - Création : brouillon « Continuer plus tard » (useFormDraft).
 */
export default function VehicleForm({ mode, title, description, breadcrumb, defaultValues = EMPTY_VEHICLE, save, onSaved, onLeave, draft }) {
  const labels = LABELS[mode];
  const form = useEntityForm({
    defaultValues,
    fieldLabels: FIELD_LABELS,
    failureMessage: labels.failure,
    buildPayload: (values, { dirtyFields }) => (mode === 'create' ? buildPayload(values) : buildChanges(values, dirtyFields, defaultValues)),
    errorField: vehicleErrorField,
    save,
    onSaved,
    onLeave,
    draft,
  });
  const {
    register,
    control,
    watch,
    formState: { errors },
  } = form.methods;
  const plate = watch('plate_number');
  const mileage = watch('mileage');
  const maxYear = maxVehicleYear();

  return (
    <FormLayout
      form={form}
      title={title}
      description={description}
      breadcrumb={breadcrumb}
      legend="Informations du véhicule"
      submitLabel={labels.submit}
      savingLabel={labels.saving}
      leaveMessage="Les informations saisies pour ce véhicule seront perdues."
      subject="ce véhicule"
    >
      <FormSection
        id="identification"
        icon={<TruckIcon className="h-5 w-5" />}
        title="Identification"
        description="L’immatriculation inscrite sur le véhicule, son type et son statut."
      >
        <div className="sm:col-span-2">
          <FormInput
            label="Immatriculation"
            name="plate_number"
            required
            autoFocus={mode === 'create'}
            placeholder="Ex : TRSRLT0018"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={60}
            inputClassName="font-mono uppercase tracking-wide placeholder:font-sans placeholder:normal-case placeholder:tracking-normal"
            hint={plateHint(plate)}
            register={register}
            error={errors.plate_number}
            rules={{ validate: validatePlate }}
          />
        </div>
        <FormSelect
          label="Type"
          name="type"
          required
          placeholder="Sélectionner un type"
          options={VEHICLE_TYPE_OPTIONS}
          register={register}
          error={errors.type}
          rules={{ required: 'Le type de véhicule est requis.' }}
        />
        <FormSelect
          label="Statut"
          name="status"
          required
          options={VEHICLE_STATUS_OPTIONS}
          register={register}
          error={errors.status}
          rules={{ required: 'Le statut est requis.' }}
        />
      </FormSection>

      <FormSection
        id="caracteristiques"
        icon={<GaugeIcon className="h-5 w-5" />}
        title="Caractéristiques"
        description="Facultatif : marque, modèle, année de mise en circulation et relevé du compteur."
        last={mode === 'edit'}
      >
        <FormInput
          label="Marque"
          name="brand"
          placeholder="Ex : Mercedes-Benz"
          maxLength={100}
          register={register}
          error={errors.brand}
          rules={{ maxLength: { value: 100, message: 'La marque ne doit pas dépasser 100 caractères.' } }}
        />
        <FormInput
          label="Modèle"
          name="model"
          placeholder="Ex : Actros"
          maxLength={100}
          register={register}
          error={errors.model}
          rules={{ maxLength: { value: 100, message: 'Le modèle ne doit pas dépasser 100 caractères.' } }}
        />
        <FormInput
          label="Année de mise en circulation"
          name="year"
          inputMode="numeric"
          placeholder={`Ex : ${maxYear - 6}`}
          maxLength={4}
          hint={`De ${VEHICLE_YEAR_MIN} à ${maxYear}.`}
          register={register}
          error={errors.year}
          rules={{ validate: validateYear }}
        />
        <FormInput
          label="Kilométrage"
          name="mileage"
          inputMode="numeric"
          placeholder="Ex : 250 000"
          maxLength={14}
          hint={mileageHint(mileage)}
          register={register}
          error={errors.mileage}
          rules={{ validate: validateMileage }}
        />
      </FormSection>

      {mode === 'create' && (
        <FormSection
          id="chauffeur"
          icon={<UserIcon className="h-5 w-5" />}
          title="Chauffeur"
          description="Facultatif. Seuls les chauffeurs libres sont proposés ; l’affectation se change ensuite depuis la fiche."
          last
        >
          <div className="sm:col-span-2">
            <Controller
              name="driver_id"
              control={control}
              render={({ field, fieldState }) => (
                <FreeDriverSelect
                  value={field.value}
                  onChange={(next) => {
                    field.onChange(next);
                    field.onBlur();
                  }}
                  error={fieldState.error?.message}
                />
              )}
            />
          </div>
        </FormSection>
      )}
    </FormLayout>
  );
}

/** Chauffeurs libres (sans véhicule actif), recherche dans la liste. */
function FreeDriverSelect({ value, onChange, error }) {
  const drivers = useDrivers();
  // Libres : actifs et sans véhicule (un chauffeur inactif ne reçoit plus de véhicule).
  const free = (drivers.data ?? []).filter((driver) => !driver.vehicle_id && driver.status !== 'inactif');
  const options = free.map((driver) => ({
    value: String(driver.id),
    label: driverName(driver),
    hint: driver.phone ? formatPhone(driver.phone) : 'Sans téléphone',
  }));
  const selected = free.find((driver) => String(driver.id) === value);
  return (
    <Combobox
      id="driver_id"
      label="Chauffeur"
      value={value}
      selectedLabel={selected ? driverName(selected) : null}
      options={options}
      loading={drivers.isLoading}
      onChange={onChange}
      placeholder="Aucun pour l’instant — rechercher…"
      emptyMessage={free.length === 0 ? 'Aucun chauffeur libre.' : 'Aucun chauffeur ne correspond.'}
      hint={drivers.isError ? 'Liste des chauffeurs indisponible : vous pourrez en affecter un depuis la fiche.' : undefined}
      error={error}
      disabled={drivers.isError}
    />
  );
}
