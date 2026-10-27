import FormInput from './FormInput';
import FormSelect from './FormSelect';
import FormLayout from './form/FormLayout';
import FormSection from './form/FormSection';
import { AlertIcon, CheckCircleIcon, ShieldIcon, UserIcon } from './icons';
import { useEntityForm } from '../hooks/useEntityForm';
import { PERMIT_CATEGORY_OPTIONS, PERMIT_MAX_YEARS } from '../utils/driverTypes';
import { permitFitsVehicle, permitValidity, requiredPermitText } from '../utils/driverPermit';
import { VEHICLE_TYPE_LABELS, VEHICLE_TYPE_OPTIONS } from '../utils/vehicleTypes';
import { driverErrorField } from '../utils/driverApiErrors';
import { validateEmail } from '../utils/email';
import { formatDate, todayInDouala } from '../utils/date';
import { cameroonE164, formatPhone, isPlausiblePhone } from '../utils/phone';

/** Valeurs d'un formulaire vierge (création). */
export const EMPTY_DRIVER = {
  first_name: '',
  last_name: '',
  phone: '',
  email: '',
  permit_number: '',
  permit_category: '',
  permit_expiry: '',
};

// Libellés repris dans le récapitulatif des erreurs (ordre du formulaire).
const FIELD_LABELS = {
  first_name: 'Prénom',
  last_name: 'Nom',
  phone: 'Téléphone',
  email: 'E-mail',
  permit_number: 'Numéro de permis',
  permit_category: 'Catégorie',
  permit_expiry: "Date d'expiration",
};

// Aide sous la catégorie : ce que chaque type de véhicule exige (mêmes règles que le serveur).
const CATEGORY_RULES = VEHICLE_TYPE_OPTIONS.filter((option) => requiredPermitText(option.value))
  .map((option) => `${option.label} : ${requiredPermitText(option.value)}`)
  .reverse()
  .join(' · ');
const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);

const PERMIT_PATTERN = /^[A-Z0-9][A-Z0-9/-]{2,49}$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Numéro de permis tel qu'il sera enregistré (même règle que le serveur) : majuscules, sans espace. */
export function normalizePermit(value) {
  return String(value ?? '').replace(/\s+/g, '').toUpperCase();
}

const squash = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');

/** « AAAA-MM-JJ » qui existe au calendrier (pas de 29 février 2027). */
function isRealDate(value) {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Date limite d'une échéance (aujourd'hui + 20 ans), en texte comparable. */
function farthestExpiry(today) {
  return `${Number(today.slice(0, 4)) + PERMIT_MAX_YEARS}${today.slice(4)}`;
}

/** Clé de comparaison d'un téléphone : « 699 00 11 22 » et « +237699001122 » sont le même numéro. */
const phoneKey = (value) => (cameroonE164(value) ?? String(value ?? '').trim());

/** Valeur d'un champ → valeur de l'API (texte nettoyé, vide → null pour les champs facultatifs). */
function toApi(key, value) {
  const text = String(value ?? '');
  if (key === 'first_name' || key === 'last_name') return squash(text);
  if (key === 'phone') return text.trim() || null;
  if (key === 'email') return text.trim().toLowerCase() || null;
  if (key === 'permit_number') return normalizePermit(text);
  if (key === 'permit_category') return text.trim().toUpperCase();
  return text.trim();
}

/**
 * Création : les champs facultatifs vides ne sont pas envoyés. Seuls les champs du formulaire
 * partent (un ancien brouillon peut encore porter un statut : il est ignoré).
 */
function buildPayload(values) {
  const payload = {};
  Object.keys(EMPTY_DRIVER).forEach((key) => {
    const converted = toApi(key, values[key]);
    if (converted !== null && converted !== '') payload[key] = converted;
  });
  return payload;
}

/**
 * Modification : seuls les champs réellement modifiés partent (PUT partiel) ; téléphone et
 * e-mail vidés partent à null. Une saisie qui revient à la valeur enregistrée (« cm-pl 000001 »
 * pour CM-PL-000001, « 699 00 11 22 » pour +237699001122) n'est pas un changement. Un permis
 * resté vide (chauffeur ancien) n'est pas envoyé : le serveur ne l'efface jamais.
 */
function buildChanges(values, dirtyFields, defaults) {
  const changes = {};
  Object.keys(dirtyFields).forEach((key) => {
    if (!dirtyFields[key] || !(key in EMPTY_DRIVER)) return;
    const next = toApi(key, values[key]);
    const previous = toApi(key, defaults[key] ?? '');
    const same = key === 'phone' ? phoneKey(next ?? '') === phoneKey(previous ?? '') : next === previous;
    if (same) return;
    if (next === '' && key.startsWith('permit_')) return;
    changes[key] = next;
  });
  return Object.keys(changes).length > 0 ? changes : null;
}

const LABELS = {
  create: { submit: 'Créer le chauffeur', saving: 'Création…', failure: 'Impossible de créer le chauffeur.' },
  edit: { submit: 'Enregistrer les modifications', saving: 'Enregistrement…', failure: 'Impossible d’enregistrer les modifications.' },
};

function validateName(label) {
  return (value) => {
    const text = squash(value);
    if (!text) return `${label} est requis.`;
    if (text.length < 2) return `${label} doit contenir au moins 2 caractères.`;
    return text.length <= 100 || `${label} ne doit pas dépasser 100 caractères.`;
  };
}

function validatePhone(value) {
  const text = String(value ?? '').trim();
  if (!text) return true;
  return isPlausiblePhone(text) || 'Numéro invalide : 8 à 15 chiffres, par exemple 699 00 11 22 ou +237 699 00 11 22.';
}

function phoneHint(value) {
  const e164 = cameroonE164(value);
  return e164 ? (
    <>
      Sera enregistré : <span className="font-medium tabular-nums text-slate-700">{formatPhone(e164)}</span>
    </>
  ) : (
    'Sans indicatif, le numéro est considéré camerounais (+237).'
  );
}

function permitNumberHint(value) {
  const permit = normalizePermit(value);
  return permit && permit !== String(value).trim() ? (
    <>
      Sera enregistré : <span className="font-mono font-medium text-slate-700">{permit}</span>
    </>
  ) : (
    'Tel qu’inscrit sur le permis, par exemple CM-PL-000001.'
  );
}

/** Aide sous la date : l'état du permis saisi, pour prévenir avant l'envoi qu'il expire bientôt. */
function expiryHint(value) {
  if (!isRealDate(value)) return 'Date de fin de validité inscrite sur le permis.';
  const validity = permitValidity(value);
  if (validity.state === 'valid') {
    return (
      <span className="inline-flex items-center gap-1 text-emerald-700">
        <CheckCircleIcon className="h-3.5 w-3.5" />
        {validity.label}
      </span>
    );
  }
  return (
    <span className={`inline-flex items-start gap-1 ${validity.state === 'expired' ? 'text-red-700' : 'text-amber-800'}`}>
      <AlertIcon className="mt-px h-3.5 w-3.5 shrink-0" />
      <span>
        {validity.label}
        {validity.state === 'soon' ? ' : pensez à faire renouveler ce permis.' : '.'}
      </span>
    </span>
  );
}

/**
 * Formulaire chauffeur, commun à la création et à la modification (ossature : useEntityForm +
 * FormLayout, comme ClientForm et VehicleForm). Le véhicule se change depuis la liste ou la
 * fiche (affectation tracée au journal d'audit).
 *
 * @param {Object} props
 * @param {'create'|'edit'} props.mode
 * @param {string} props.title
 * @param {import('react').ReactNode} props.description
 * @param {{ label: string, to?: string, state?: Object }[]} props.breadcrumb - Dernier élément : la page courante.
 * @param {Object} [props.defaultValues=EMPTY_DRIVER]
 * @param {(payload: Object) => Promise<Object>} props.save - Envoie le chauffeur (mutateAsync).
 * @param {(driver: Object|null) => void} props.onSaved - null : rien n'avait changé.
 * @param {() => void} props.onLeave - Annuler ou abandonner la saisie.
 * @param {Object} [props.draft] - Création : brouillon « Continuer plus tard » (useFormDraft).
 * @param {{ plate_number: string, type: string }|null} [props.vehicle] - Modification : véhicule
 *   conduit, dont le type borne la catégorie du permis (le serveur refuserait : 409).
 */
export default function DriverForm({ mode, title, description, breadcrumb, defaultValues = EMPTY_DRIVER, save, onSaved, onLeave, draft, vehicle = null }) {
  const labels = LABELS[mode];
  const form = useEntityForm({
    defaultValues,
    fieldLabels: FIELD_LABELS,
    failureMessage: labels.failure,
    buildPayload: (values, { dirtyFields }) => (mode === 'create' ? buildPayload(values) : buildChanges(values, dirtyFields, defaultValues)),
    errorField: driverErrorField,
    save,
    onSaved,
    onLeave,
    draft,
  });
  const {
    register,
    watch,
    formState: { errors },
  } = form.methods;
  const phone = watch('phone');
  const permitNumber = watch('permit_number');
  const expiry = watch('permit_expiry');
  // Un chauffeur ancien sans permis peut le rester ; un nouveau, ou un permis déjà saisi, doit en avoir un.
  const permitRequired = (key) => mode === 'create' || Boolean(defaultValues[key]);

  function validatePermitNumber(value) {
    const permit = normalizePermit(value);
    if (!permit) return permitRequired('permit_number') ? 'Le numéro de permis est requis.' : true;
    if (permit === normalizePermit(defaultValues.permit_number)) return true;
    return PERMIT_PATTERN.test(permit) || 'Le numéro de permis doit contenir 3 à 50 caractères : lettres, chiffres, « / » ou « - » (ex. CM-PL-000001).';
  }

  // Exigence du véhicule conduit, s'il en a une.
  const vehicleRequirement = vehicle ? requiredPermitText(vehicle.type) : null;

  function validateCategory(value) {
    if (!value) return permitRequired('permit_category') ? 'La catégorie du permis est requise.' : true;
    // Une catégorie déjà enregistrée, même non conforme, ne bloque pas le reste de la fiche.
    if (!vehicleRequirement || value === defaultValues.permit_category || permitFitsVehicle(value, vehicle.type)) return true;
    const name = squash(`${defaultValues.first_name} ${defaultValues.last_name}`);
    return `Avec la catégorie ${value}, ${name} ne pourrait plus conduire ${vehicle.plate_number} (${vehicleRequirement} exigée) : retirez-le d’abord de ce véhicule.`;
  }

  function validateExpiry(value) {
    const text = String(value ?? '').trim();
    if (!text) return permitRequired('permit_expiry') ? "La date d'expiration du permis est requise." : true;
    if (!isRealDate(text)) return "La date d'expiration doit être une date valide.";
    // Un permis déjà échu n'empêche pas de corriger le reste de la fiche : seule une date saisie est jugée.
    if (text === defaultValues.permit_expiry) return true;
    const today = todayInDouala();
    if (text < today) return `Ce permis est déjà expiré (le ${formatDate(text)}) : saisissez la date d'expiration du permis en cours de validité.`;
    return text <= farthestExpiry(today) || `Cette date est trop lointaine (au plus ${PERMIT_MAX_YEARS} ans) : vérifiez l'année.`;
  }

  return (
    <FormLayout
      form={form}
      title={title}
      description={description}
      breadcrumb={breadcrumb}
      legend="Informations du chauffeur"
      submitLabel={labels.submit}
      savingLabel={labels.saving}
      leaveMessage="Les informations saisies pour ce chauffeur seront perdues."
      subject="ce chauffeur"
    >
      <FormSection
        id="identite"
        icon={<UserIcon className="h-5 w-5" />}
        title="Identité"
        description="Nom du chauffeur et moyens de le joindre. Le téléphone est enregistré au format international."
      >
        <FormInput
          label="Prénom"
          name="first_name"
          required
          autoFocus={mode === 'create'}
          autoComplete="off"
          maxLength={100}
          placeholder="Ex : Jean"
          register={register}
          error={errors.first_name}
          rules={{ validate: validateName('Le prénom') }}
        />
        <FormInput
          label="Nom"
          name="last_name"
          required
          autoComplete="off"
          maxLength={100}
          placeholder="Ex : Mbarga"
          register={register}
          error={errors.last_name}
          rules={{ validate: validateName('Le nom') }}
        />
        <FormInput
          label="Téléphone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          maxLength={30}
          placeholder="Ex : 699 00 11 22"
          hint={phoneHint(phone)}
          register={register}
          error={errors.phone}
          rules={{ validate: validatePhone }}
        />
        <FormInput
          label="E-mail"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="off"
          maxLength={255}
          placeholder="Ex : jean.mbarga@societe.cm"
          register={register}
          error={errors.email}
          rules={{ validate: (value) => validateEmail(value) }}
        />
      </FormSection>

      <FormSection
        id="permis"
        icon={<ShieldIcon className="h-5 w-5" />}
        title="Permis de conduire"
        description="Numéro, catégorie (A à E) et date de fin de validité. Une alerte prévient 30 jours avant l’échéance ; un permis expiré met le chauffeur hors service jusqu’au renouvellement."
        last
      >
        <div className="sm:col-span-2">
          <FormInput
            label="Numéro de permis"
            name="permit_number"
            required={permitRequired('permit_number')}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={60}
            placeholder="Ex : CM-PL-000001"
            inputClassName="font-mono uppercase tracking-wide placeholder:font-sans placeholder:normal-case placeholder:tracking-normal"
            hint={permitNumberHint(permitNumber)}
            register={register}
            error={errors.permit_number}
            rules={{ validate: validatePermitNumber }}
          />
        </div>
        <FormSelect
          label="Catégorie"
          name="permit_category"
          required={permitRequired('permit_category')}
          placeholder="Sélectionner une catégorie"
          options={PERMIT_CATEGORY_OPTIONS}
          hint={
            vehicleRequirement
              ? `Conduit ${vehicle.plate_number} (${lowerFirst(VEHICLE_TYPE_LABELS[vehicle.type] ?? vehicle.type)}) : ${vehicleRequirement} exigée.`
              : `${CATEGORY_RULES}.`
          }
          register={register}
          error={errors.permit_category}
          rules={{ validate: validateCategory }}
        />
        <FormInput
          label="Date d'expiration"
          name="permit_expiry"
          type="date"
          required={permitRequired('permit_expiry')}
          hint={expiryHint(expiry)}
          register={register}
          error={errors.permit_expiry}
          rules={{ validate: validateExpiry }}
        />
      </FormSection>
    </FormLayout>
  );
}
