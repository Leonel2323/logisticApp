import { forwardRef, useId } from 'react';
import { Controller } from 'react-hook-form';
import FormInput from './FormInput';
import Combobox from './Combobox';
import FormLayout from './form/FormLayout';
import FormSection from './form/FormSection';
import { GaugeIcon, InfoIcon, TruckIcon, UserIcon } from './icons';
import { useEntityForm } from '../hooks/useEntityForm';
import { driverName, useDrivers } from '../hooks/useDrivers';
import {
  LEGACY_TRAILER_OPTION,
  LEGACY_TRAILER_TYPE,
  TRACTOR_SEMI_TYPE,
  VEHICLE_TYPE_LABELS,
  VEHICLE_TYPE_OPTIONS,
  VEHICLE_YEAR_MIN,
  formatMileage,
  maxVehicleYear,
} from '../utils/vehicleTypes';
import { vehicleErrorField } from '../utils/vehicleApiErrors';
import { formatPhone } from '../utils/phone';
import { permitFitsVehicle, permitMismatch, requiredPermitText } from '../utils/driverPermit';

const INT_MAX = 2147483647;

/** Valeurs d'un formulaire vierge (création). Les nombres et les ids sont en texte (champs). */
export const EMPTY_VEHICLE = {
  type: '',
  plate_number: '',
  trailer_plate_number: '',
  brand: '',
  model: '',
  year: '',
  mileage: '',
  driver_id: '',
};

// Libellés repris dans le récapitulatif des erreurs (ordre du formulaire).
const FIELD_LABELS = {
  type: 'Type de véhicule',
  plate_number: 'Immatriculation',
  trailer_plate_number: 'Immatriculation de la semi-remorque',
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

// Une phrase par type, pour choisir en connaissance de cause.
const TYPE_DESCRIPTIONS = {
  TRACTEUR_SEMI: 'Deux immatriculations (tracteur et semi-remorque) ; tous les conteneurs.',
  PORTEUR: 'Une seule immatriculation ; conteneurs de 20 pieds au plus.',
  REMORQUE: 'Ancien type : rattachez cette remorque à son tracteur depuis la fiche.',
};

// Anciens types d'un brouillon enregistré avant la migration 20261023000001.
const FORMER_TYPES = { TRACTEUR: TRACTOR_SEMI_TYPE, CAMION: 'PORTEUR' };

/** Valeurs de départ : seuls les champs du formulaire, anciens types d'un brouillon convertis. */
function initialValues(values) {
  const known = Object.fromEntries(Object.keys(EMPTY_VEHICLE).map((key) => [key, values?.[key] ?? EMPTY_VEHICLE[key]]));
  return { ...known, type: FORMER_TYPES[known.type] ?? known.type };
}

const isTractor = (type) => type === TRACTOR_SEMI_TYPE;

/** Kilométrage saisi « 250 000 » ou « 250000 » → chiffres seuls. */
const mileageDigits = (value) => String(value ?? '').replace(/\s/g, '');

/** Contrôle d'une immatriculation ; `subject` : « L'immatriculation » ou « L'immatriculation de la semi-remorque ». */
function checkPlate(value, subject) {
  const plate = normalizePlate(value);
  if (!plate) return `${subject} est requise.`;
  if (!/^[A-Z0-9]+$/.test(plate)) return `${subject} ne doit contenir que des lettres et des chiffres (espaces et tirets acceptés).`;
  if (plate.length < 4) return `${subject} doit contenir au moins 4 lettres ou chiffres.`;
  return plate.length <= 50 || `${subject} ne doit pas dépasser 50 caractères.`;
}

const validatePlate = (value) => checkPlate(value, "L'immatriculation");

/** Semi-remorque : requise pour un tracteur, différente de la plaque du tracteur. */
function validateTrailerPlate(value, values) {
  if (!isTractor(values.type)) return true;
  const checked = checkPlate(value, "L'immatriculation de la semi-remorque");
  if (checked !== true) return checked;
  return normalizePlate(value) !== normalizePlate(values.plate_number) || 'Les immatriculations du tracteur et de la semi-remorque doivent être différentes.';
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
  if (key === 'trailer_plate_number') return normalizePlate(value) || null;
  if (key === 'brand' || key === 'model') return value.trim() || null;
  if (key === 'year') return value.trim() ? Number(value.trim()) : null;
  if (key === 'mileage') return mileageDigits(value) ? Number(mileageDigits(value)) : null;
  if (key === 'driver_id') return value ? Number(value) : null;
  return value;
}

/** La semi-remorque n'existe que pour un tracteur : un camion porteur n'en garde aucune. */
const effective = (values) => (isTractor(values.type) ? values : { ...values, trailer_plate_number: '' });

/** Création : les champs facultatifs vides ne sont pas envoyés ; le statut n'est jamais saisi. */
function buildPayload(values) {
  const payload = {};
  Object.entries(effective(values)).forEach(([key, value]) => {
    if (!(key in EMPTY_VEHICLE)) return;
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
  const current = effective(values);
  // Changer de type peut retirer la semi-remorque (camion porteur) sans toucher à son champ.
  const keys = new Set([...Object.keys(dirtyFields).filter((key) => dirtyFields[key]), ...(dirtyFields.type ? ['trailer_plate_number'] : [])]);
  keys.forEach((key) => {
    if (key === 'driver_id' || !(key in EMPTY_VEHICLE)) return;
    const next = toApi(key, current[key]);
    if (next !== toApi(key, defaults[key] ?? '')) changes[key] = next;
  });
  return Object.keys(changes).length > 0 ? changes : null;
}

const LABELS = {
  create: { submit: 'Créer le véhicule', saving: 'Création…', failure: 'Impossible de créer le véhicule.' },
  edit: { submit: 'Enregistrer les modifications', saving: 'Enregistrement…', failure: 'Impossible d’enregistrer les modifications.' },
};

/** Aide sous une plaque : aperçu de ce qui sera enregistré quand la saisie diffère. */
function plateHint(value, fallback) {
  const plate = normalizePlate(value);
  return plate && plate !== String(value ?? '').trim() ? (
    <>
      Sera enregistrée : <span className="font-mono font-medium text-slate-700">{plate}</span>
    </>
  ) : (
    fallback
  );
}

const PLATE_INPUT = 'font-mono uppercase tracking-wide placeholder:font-sans placeholder:normal-case placeholder:tracking-normal';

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
 * @param {{ label: string, to?: string, state?: Object }[]} props.breadcrumb - Dernier élément : la page courante.
 * @param {Object} [props.defaultValues=EMPTY_VEHICLE]
 * @param {(payload: Object) => Promise<Object>} props.save - Envoie le véhicule (mutateAsync).
 * @param {(vehicle: Object|null) => void} props.onSaved - null : rien n'avait changé.
 * @param {() => void} props.onLeave - Annuler ou abandonner la saisie.
 * @param {Object} [props.draft] - Création : brouillon « Continuer plus tard » (useFormDraft).
 */
export default function VehicleForm({ mode, title, description, breadcrumb, defaultValues = EMPTY_VEHICLE, save, onSaved, onLeave, draft }) {
  const labels = LABELS[mode];
  const initial = initialValues(defaultValues);
  const form = useEntityForm({
    defaultValues: initial,
    fieldLabels: FIELD_LABELS,
    failureMessage: labels.failure,
    buildPayload: (values, { dirtyFields }) => (mode === 'create' ? buildPayload(values) : buildChanges(values, dirtyFields, initial)),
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
  const drivers = useDrivers({ enabled: mode === 'create' });
  // Le permis du chauffeur choisi doit permettre le type (le serveur refuserait : 409).
  const driverPermitError = (value, vehicleType) => {
    const driver = value && (drivers.data ?? []).find((item) => String(item.id) === value);
    const mismatch = driver && permitMismatch(driver, vehicleType);
    return mismatch ? `${driverName(driver)} — ${mismatch.charAt(0).toLowerCase()}${mismatch.slice(1)}` : true;
  };
  const type = watch('type');
  const plate = watch('plate_number');
  const trailerPlate = watch('trailer_plate_number');
  const mileage = watch('mileage');
  const maxYear = maxVehicleYear();
  const tractor = isTractor(type);
  // Ancienne remorque : son type reste affiché (et conservé) tant qu'on n'en choisit pas un autre.
  const typeOptions = initial.type === LEGACY_TRAILER_TYPE ? [...VEHICLE_TYPE_OPTIONS, LEGACY_TRAILER_OPTION] : VEHICLE_TYPE_OPTIONS;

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
        description="Le type de véhicule, puis la ou les immatriculations inscrites sur le véhicule."
      >
        <div className="sm:col-span-2">
          <VehicleTypeRadioGroup
            {...register('type', {
              required: 'Le type de véhicule est requis.',
              // La règle de la semi-remorque dépend du type : contrôlée de nouveau au changement.
              // Idem pour le permis du chauffeur choisi.
              onChange: () => {
                if (form.methods.formState.touchedFields.trailer_plate_number) form.methods.trigger('trailer_plate_number');
                if (form.methods.getValues('driver_id')) form.methods.trigger('driver_id');
              },
            })}
            options={typeOptions}
            value={type}
            autoFocus={mode === 'create'}
            error={errors.type?.message}
          />
        </div>
        <div className={tractor ? '' : 'sm:col-span-2'}>
          <FormInput
            label={tractor ? 'Immatriculation du tracteur' : 'Immatriculation'}
            name="plate_number"
            required
            placeholder="Ex : TRSRLT0018"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={60}
            inputClassName={PLATE_INPUT}
            hint={plateHint(plate, tractor ? 'Inscrite sur le tracteur, par exemple TRSRLT0018.' : 'Telle qu’inscrite sur le véhicule, par exemple TRSRLT0018.')}
            register={register}
            error={errors.plate_number}
            rules={{ validate: validatePlate }}
          />
        </div>
        {tractor && (
          <FormInput
            label="Immatriculation de la semi-remorque"
            name="trailer_plate_number"
            required
            placeholder="Ex : SRCE0122"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={60}
            inputClassName={PLATE_INPUT}
            hint={plateHint(trailerPlate, 'Inscrite sur la semi-remorque attelée au tracteur.')}
            register={register}
            error={errors.trailer_plate_number}
            rules={{ validate: validateTrailerPlate }}
          />
        )}
        {mode === 'create' && (
          <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-600 ring-1 ring-inset ring-slate-200 sm:col-span-2">
            <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            <span>
              Le véhicule est créé <span className="font-medium text-slate-800">Disponible</span>. Son statut suit ensuite ses missions
              (traitement d’un conteneur) et sa maintenance, depuis sa fiche.
            </span>
          </p>
        )}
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
          description="Facultatif. Seuls les chauffeurs libres, en service et au permis adapté au type sont proposés ; l’affectation se change ensuite depuis la fiche."
          last
        >
          <div className="sm:col-span-2">
            <Controller
              name="driver_id"
              control={control}
              rules={{ validate: (value, values) => driverPermitError(value, values.type) }}
              render={({ field, fieldState }) => (
                <FreeDriverSelect
                  drivers={drivers}
                  vehicleType={type}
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

/**
 * Chauffeurs libres (sans véhicule actif, en service) dont le permis permet le type choisi,
 * recherche dans la liste. Un chauffeur déjà choisi reste nommé si le type change : la règle
 * du champ dit alors pourquoi il ne convient plus.
 */
function FreeDriverSelect({ drivers, vehicleType, value, onChange, error }) {
  const available = (drivers.data ?? []).filter((driver) => !driver.vehicle_id && driver.status !== 'inactif');
  const free = available.filter((driver) => permitFitsVehicle(driver.permit_category, vehicleType));
  const unfit = available.length - free.length;
  const requirement = requiredPermitText(vehicleType);
  const options = free.map((driver) => ({
    value: String(driver.id),
    label: driverName(driver),
    hint: driver.phone ? formatPhone(driver.phone) : 'Sans téléphone',
  }));
  const selected = available.find((driver) => String(driver.id) === value);
  const permitHint =
    requirement && unfit > 0
      ? `${VEHICLE_TYPE_LABELS[vehicleType]} : seuls les chauffeurs au permis de ${requirement} sont proposés (${unfit} écarté${unfit > 1 ? 's' : ''}).`
      : undefined;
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
      hint={drivers.isError ? 'Liste des chauffeurs indisponible : vous pourrez en affecter un depuis la fiche.' : permitHint}
      error={error}
      disabled={drivers.isError}
    />
  );
}

/**
 * Choix du type en cartes radio (flèches du clavier natives), chacune avec sa description, comme
 * le choix du rôle d'un compte. Compatible react-hook-form : `{...register('type')}` est appliqué
 * à chaque bouton radio ; le premier porte l'id « type » (récapitulatif des erreurs).
 */
const VehicleTypeRadioGroup = forwardRef(function VehicleTypeRadioGroup({ options, value, error, autoFocus, ...radioProps }, ref) {
  const ids = useId();
  const labelId = `${ids}-libelle`;
  const errorId = `${ids}-erreur`;
  return (
    <div className="flex flex-col gap-2">
      <p id={labelId} className="text-sm font-medium text-slate-700">
        Type de véhicule <span className="text-red-600" aria-hidden="true">*</span>
      </p>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-required="true"
        aria-describedby={error ? errorId : undefined}
        aria-invalid={error ? true : undefined}
        className="grid gap-2 sm:grid-cols-2"
      >
        {options.map((option, index) => {
          const inputId = index === 0 ? 'type' : `${ids}-${option.value}`;
          const descriptionId = `${ids}-${option.value}-description`;
          const selected = value === option.value;
          return (
            <label
              key={option.value}
              htmlFor={inputId}
              className={`flex min-h-11 cursor-pointer gap-3 rounded-xl p-3 ring-1 transition-colors duration-150 hover:bg-slate-50 has-focus-visible:ring-2 has-focus-visible:ring-slate-500 ${
                selected ? 'bg-slate-50 ring-slate-900' : error ? 'ring-red-300' : 'ring-slate-200'
              }`}
            >
              <input
                {...radioProps}
                ref={ref}
                id={inputId}
                type="radio"
                value={option.value}
                // Premier choix : point d'entrée du formulaire en création.
                autoFocus={autoFocus && index === 0}
                aria-describedby={descriptionId}
                className="mt-0.5 h-4 w-4 shrink-0 accent-slate-900 focus:outline-none"
              />
              <span className="flex flex-col">
                <span className="text-sm font-medium text-slate-900">{option.label}</span>
                <span id={descriptionId} className="text-xs text-slate-600">
                  {TYPE_DESCRIPTIONS[option.value]}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
});
