import { useState } from 'react';
import { Controller } from 'react-hook-form';
import FormInput from './FormInput';
import Combobox from './Combobox';
import FormLayout from './form/FormLayout';
import FormSection from './form/FormSection';
import { DropletIcon, GaugeIcon, TruckIcon } from './icons';
import { useEntityForm } from '../hooks/useEntityForm';
import { useVehicleSearch } from '../hooks/useVehicles';
import { useFuelStations, useVehicleFuelStats } from '../hooks/useFuel';
import { fuelErrorField } from '../utils/fuelApiErrors';
import {
  FUEL_MAX_AMOUNT,
  FUEL_MAX_LITERS,
  FUEL_MAX_MILEAGE,
  FUEL_STATION_MAX_LENGTH,
  formatConsumption,
  formatCostPerKm,
  formatCostPerLiter,
  formatNumber,
  parseDecimal,
  round2,
} from '../utils/fuel';
import { VEHICLE_TYPE_LABELS, formatMileage, vehicleLabel } from '../utils/vehicleTypes';
import { formatDate, todayInDouala } from '../utils/date';

/** Valeurs d'un formulaire vierge (création), datées d'aujourd'hui à Douala. Nombres en texte (champs). */
export function emptyFuel() {
  return { vehicle_id: '', transaction_date: todayInDouala(), quantity_liters: '', amount: '', mileage: '', station: '' };
}

// Libellés repris dans le récapitulatif des erreurs (ordre du formulaire).
const FIELD_LABELS = {
  vehicle_id: 'Véhicule',
  transaction_date: 'Date du plein',
  quantity_liters: 'Quantité',
  amount: 'Montant',
  mileage: 'Kilométrage',
  station: 'Station',
};

const STATIONS_LIST_ID = 'fuel-stations';

/** Kilométrage saisi « 152 300 » ou « 152300 » → chiffres seuls. */
const mileageDigits = (value) => String(value ?? '').replace(/[\s\u00a0\u202f]/g, '');
const twoDecimals = (number) => Math.abs(Math.round(number * 100) - number * 100) < 1e-6;

/** Règle d'un nombre décimal positif, plafonné, à 2 décimales au plus (mêmes bornes que le serveur). */
function decimalRule({ required, invalid, positive, max, tooBig, decimals }) {
  return (value) => {
    const number = parseDecimal(value);
    if (number === null) return required;
    if (Number.isNaN(number)) return invalid;
    if (number <= 0) return positive;
    if (number > max) return tooBig;
    return twoDecimals(number) || decimals;
  };
}

const validateQuantity = decimalRule({
  required: 'La quantité (en litres) est requise.',
  invalid: 'Saisissez un nombre de litres, par exemple 120,5.',
  positive: 'La quantité doit être supérieure à 0 litre.',
  max: FUEL_MAX_LITERS,
  tooBig: `La quantité ne peut pas dépasser ${formatNumber(FUEL_MAX_LITERS)} litres par transaction.`,
  decimals: 'La quantité accepte au plus 2 décimales.',
});

const validateAmount = decimalRule({
  required: 'Le montant est requis.',
  invalid: 'Saisissez un montant en FCFA, par exemple 99 600.',
  positive: 'Le montant doit être supérieur à 0 FCFA.',
  max: FUEL_MAX_AMOUNT,
  tooBig: 'Le montant est trop élevé.',
  decimals: 'Le montant accepte au plus 2 décimales.',
});

function isCalendarDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validateDate(value) {
  if (!value) return 'La date du plein est requise.';
  if (!isCalendarDay(value)) return 'Saisissez une date valide.';
  return value <= todayInDouala() || 'La date du plein ne peut pas être dans le futur.';
}

/**
 * Compteur : entier, et — quand on en est sûr (plein daté au plus tôt du jour du dernier
 * relevé) — pas en dessous du dernier relevé du véhicule. Le serveur reste juge (409).
 */
function validateMileage(value, lastReading, date) {
  const digits = mileageDigits(value);
  if (!digits) return 'Le kilométrage est requis.';
  if (!/^\d+$/.test(digits)) return 'Saisissez le relevé du compteur en kilomètres entiers, par exemple 152 300.';
  const mileage = Number(digits);
  if (mileage > FUEL_MAX_MILEAGE) return `Le kilométrage ne peut pas dépasser ${formatNumber(FUEL_MAX_MILEAGE)} km.`;
  if (lastReading && date && date >= lastReading.date && mileage < lastReading.mileage) {
    return `Inférieur au dernier relevé de ce véhicule (${formatMileage(lastReading.mileage)} le ${formatDate(lastReading.date)}) : le compteur ne peut pas reculer.`;
  }
  return true;
}

/** Valeur d'un champ → valeur de l'API (nombres, station vide → null). */
function toApi(key, value) {
  if (key === 'vehicle_id') return value ? Number(value) : null;
  if (key === 'quantity_liters' || key === 'amount') return parseDecimal(value);
  if (key === 'mileage') return mileageDigits(value) ? Number(mileageDigits(value)) : null;
  if (key === 'station') return String(value ?? '').trim() || null;
  return value;
}

/** Création : tous les champs, sauf une station vide. */
function buildPayload(values) {
  const payload = {};
  Object.keys(FIELD_LABELS).forEach((key) => {
    const converted = toApi(key, values[key]);
    if (converted !== null && converted !== '') payload[key] = converted;
  });
  return payload;
}

/**
 * Modification : seuls les champs réellement modifiés partent (PUT partiel) ; une station vidée
 * part à null. Une saisie qui revient à la valeur enregistrée (« 120.50 » pour 120,5) n'est pas
 * un changement.
 */
function buildChanges(values, dirtyFields, defaults) {
  const changes = {};
  Object.keys(dirtyFields).forEach((key) => {
    if (!dirtyFields[key] || !(key in FIELD_LABELS)) return;
    const next = toApi(key, values[key]);
    if (next !== toApi(key, defaults[key] ?? '')) changes[key] = next;
  });
  return Object.keys(changes).length > 0 ? changes : null;
}

const LABELS = {
  create: { submit: 'Enregistrer le ravitaillement', saving: 'Enregistrement…', failure: 'Impossible d’enregistrer le ravitaillement.' },
  edit: { submit: 'Enregistrer les modifications', saving: 'Enregistrement…', failure: 'Impossible d’enregistrer les modifications.' },
};

/** « Tracteur · Mercedes Actros » sous la plaque choisie. */
const vehicleHint = (vehicle) => (vehicle ? [VEHICLE_TYPE_LABELS[vehicle.type], vehicleLabel(vehicle)].filter(Boolean).join(' · ') : '');

/**
 * Formulaire de ravitaillement, commun à la création et à la modification (ossature :
 * useEntityForm + FormLayout, comme ClientForm). Calculs prévisualisés pendant la saisie :
 * coût par litre, distance depuis le plein précédent, consommation et coût au kilomètre.
 *
 * @param {Object} props
 * @param {'create'|'edit'} props.mode
 * @param {string} props.title
 * @param {import('react').ReactNode} props.description
 * @param {{ label: string, to?: string, state?: Object }[]} props.breadcrumb
 * @param {Object} props.defaultValues
 * @param {{ id: number, plate_number: string, type?: string, brand?: string, model?: string }|null} [props.initialVehicle] -
 *   modification : véhicule de la transaction (sa plaque s'affiche avant toute recherche).
 * @param {number|null} [props.previousMileage] - modification : relevé du plein précédent.
 * @param {(payload: Object) => Promise<Object>} props.save
 * @param {(transaction: Object|null) => void} props.onSaved - null : rien n'avait changé.
 * @param {() => void} props.onLeave
 * @param {Object} [props.draft] - Création : brouillon « Continuer plus tard » (useFormDraft).
 */
export default function FuelForm({
  mode,
  title,
  description,
  breadcrumb,
  defaultValues,
  initialVehicle = null,
  previousMileage = null,
  save,
  onSaved,
  onLeave,
  draft,
}) {
  const labels = LABELS[mode];
  const form = useEntityForm({
    defaultValues,
    fieldLabels: FIELD_LABELS,
    failureMessage: labels.failure,
    buildPayload: (values, { dirtyFields }) => (mode === 'create' ? buildPayload(values) : buildChanges(values, dirtyFields, defaultValues)),
    errorField: fuelErrorField,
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

  const vehicleSearch = useVehicleSearch();
  const stations = useFuelStations();
  const [chosenVehicle, setChosenVehicle] = useState(initialVehicle);

  const [vehicleId, date, quantityText, amountText, mileageText] = watch(['vehicle_id', 'transaction_date', 'quantity_liters', 'amount', 'mileage']);

  // Création : dernier relevé du véhicule choisi (contrôle du compteur et aperçu de la distance).
  const vehicleStats = useVehicleFuelStats(vehicleId || null, mode === 'create' ? { months: 1 } : { months: 1, enabled: false });
  const stats = mode === 'create' && vehicleId ? vehicleStats.data : null;
  const lastReading = stats?.last_mileage != null ? { mileage: stats.last_mileage, date: stats.last_transaction_date } : null;

  // Relevé de référence de l'aperçu : le dernier (création, plein le plus récent) ou le
  // précédent (modification, tant que le véhicule et la date ne changent pas).
  const editReferenceValid = mode === 'edit' && vehicleId === defaultValues.vehicle_id && date === defaultValues.transaction_date;
  const referenceMileage =
    mode === 'create' ? (lastReading && date >= lastReading.date ? lastReading.mileage : null) : editReferenceValid ? previousMileage : null;

  const options = vehicleSearch.vehicles.map((vehicle) => ({ value: String(vehicle.id), label: vehicle.plate_number, hint: vehicleHint(vehicle) }));
  if (initialVehicle && !options.some((option) => option.value === String(initialVehicle.id))) {
    options.unshift({ value: String(initialVehicle.id), label: initialVehicle.plate_number, hint: vehicleHint(initialVehicle) });
  }
  const selected = chosenVehicle && String(chosenVehicle.id) === vehicleId ? chosenVehicle : null;

  // Aperçu : calculé sur les valeurs valides seulement, jamais « NaN ».
  const quantity = parseDecimal(quantityText);
  const amount = parseDecimal(amountText);
  const mileage = /^\d+$/.test(mileageDigits(mileageText)) ? Number(mileageDigits(mileageText)) : null;
  const validQuantity = quantity > 0 ? quantity : null;
  const costPerLiter = validQuantity && amount > 0 ? round2(amount / validQuantity) : null;
  const distance = referenceMileage != null && mileage != null && mileage >= referenceMileage ? mileage - referenceMileage : null;
  const consumption = distance > 0 && validQuantity ? round2((validQuantity / distance) * 100) : null;
  const costPerKm = distance > 0 && amount > 0 ? round2(amount / distance) : null;

  let mileageHint = 'Relevé du compteur au moment du plein, en kilomètres.';
  if (mode === 'edit') {
    mileageHint = previousMileage != null ? `Relevé précédent : ${formatMileage(previousMileage)}.` : 'Premier relevé enregistré pour ce véhicule.';
  } else if (vehicleId && vehicleStats.isLoading) {
    mileageHint = 'Recherche du dernier relevé…';
  } else if (vehicleId && stats) {
    mileageHint = lastReading
      ? `Dernier relevé : ${formatMileage(lastReading.mileage)} le ${formatDate(lastReading.date)}.`
      : 'Premier plein enregistré pour ce véhicule : la consommation sera calculée au suivant.';
  }

  return (
    <FormLayout
      form={form}
      title={title}
      description={description}
      breadcrumb={breadcrumb}
      legend="Informations du ravitaillement"
      submitLabel={labels.submit}
      savingLabel={labels.saving}
      leaveMessage="Les informations saisies pour ce ravitaillement seront perdues."
      subject="ce ravitaillement"
    >
      <FormSection
        id="vehicule"
        icon={<TruckIcon className="h-5 w-5" />}
        title="Véhicule et date"
        description="Le véhicule ravitaillé et le jour du plein, à l’heure de Douala."
      >
        <Controller
          name="vehicle_id"
          control={control}
          rules={{ required: 'Le véhicule est requis.' }}
          render={({ field, fieldState }) => (
            <Combobox
              id="vehicle_id"
              label="Véhicule"
              required
              autoFocus={mode === 'create'}
              value={field.value}
              selectedLabel={selected?.plate_number ?? null}
              options={options}
              onSearch={vehicleSearch.onSearch}
              loading={vehicleSearch.searching}
              onChange={(next) => {
                setChosenVehicle(vehicleSearch.vehicles.find((vehicle) => String(vehicle.id) === next) ?? (next === String(initialVehicle?.id) ? initialVehicle : null));
                field.onChange(next);
                field.onBlur();
              }}
              placeholder="Rechercher une plaque…"
              emptyMessage="Aucun véhicule ne correspond."
              hint={
                vehicleSearch.isError
                  ? 'Liste des véhicules indisponible pour le moment.'
                  : selected
                    ? vehicleHint(selected) || undefined
                    : 'Plaque, marque ou modèle.'
              }
              error={fieldState.error?.message}
            />
          )}
        />
        <FormInput
          label="Date du plein"
          name="transaction_date"
          type="date"
          required
          max={todayInDouala()}
          register={register}
          error={errors.transaction_date}
          rules={{ validate: validateDate, deps: ['mileage'] }}
        />
      </FormSection>

      <FormSection
        id="plein"
        icon={<DropletIcon className="h-5 w-5" />}
        title="Plein"
        description="Quantité et montant du ticket. La station est facultative ; choisissez-la dans les suggestions pour garder une seule orthographe."
      >
        <FormInput
          label="Quantité (L)"
          name="quantity_liters"
          required
          inputMode="decimal"
          placeholder="Ex : 120,5"
          maxLength={12}
          inputClassName="tabular-nums"
          hint={`Au plus ${formatNumber(FUEL_MAX_LITERS)} litres par transaction.`}
          register={register}
          error={errors.quantity_liters}
          rules={{ validate: validateQuantity }}
        />
        <FormInput
          label="Montant (FCFA)"
          name="amount"
          required
          inputMode="decimal"
          placeholder="Ex : 99 600"
          maxLength={20}
          inputClassName="tabular-nums"
          hint={costPerLiter != null ? `Soit ${formatCostPerLiter(costPerLiter)}.` : 'Montant payé, tel qu’indiqué sur le ticket.'}
          register={register}
          error={errors.amount}
          rules={{ validate: validateAmount }}
        />
        <div className="sm:col-span-2">
          <FormInput
            label="Station"
            name="station"
            placeholder="Ex : Total Bonabéri"
            maxLength={FUEL_STATION_MAX_LENGTH}
            autoComplete="off"
            list={STATIONS_LIST_ID}
            register={register}
            error={errors.station}
            rules={{ maxLength: { value: FUEL_STATION_MAX_LENGTH, message: `La station ne doit pas dépasser ${FUEL_STATION_MAX_LENGTH} caractères.` } }}
          />
          <datalist id={STATIONS_LIST_ID}>
            {(stations.data ?? []).map((station) => (
              <option key={station.name} value={station.name} />
            ))}
          </datalist>
        </div>
      </FormSection>

      <FormSection
        id="compteur"
        icon={<GaugeIcon className="h-5 w-5" />}
        title="Compteur"
        description="Le relevé au moment du plein : il ne peut pas être inférieur à un relevé plus ancien du même véhicule."
        last
      >
        <FormInput
          label="Kilométrage"
          name="mileage"
          required
          inputMode="numeric"
          placeholder="Ex : 152 300"
          maxLength={12}
          inputClassName="tabular-nums"
          hint={mileageHint}
          register={register}
          error={errors.mileage}
          rules={{ validate: (value, values) => validateMileage(value, mode === 'create' ? lastReading : null, values.transaction_date) }}
        />
        <div role="group" aria-label="Aperçu des calculs" className="rounded-lg border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Aperçu des calculs</p>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
            <PreviewItem label="Coût par litre" value={formatCostPerLiter(costPerLiter)} />
            <PreviewItem label="Distance" value={distance != null ? `+${formatMileage(distance)}` : null} />
            <PreviewItem label="Consommation" value={formatConsumption(consumption)} />
            <PreviewItem label="Coût au km" value={formatCostPerKm(costPerKm)} />
          </dl>
          <p className="mt-2 text-xs text-slate-500">
            Méthode « plein à plein » : les litres de ce plein couvrent la distance parcourue depuis le précédent. Valeurs définitives à l’enregistrement.
          </p>
        </div>
      </FormSection>
    </FormLayout>
  );
}

function PreviewItem({ label, value }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className={`font-medium tabular-nums ${value ? 'text-slate-900' : 'text-slate-400'}`}>{value ?? '—'}</dd>
    </div>
  );
}
