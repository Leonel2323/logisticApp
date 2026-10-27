import { useState } from 'react';
import FormInput from './FormInput';
import FormSelect from './FormSelect';
import FormTextarea from './FormTextarea';
import FormLayout from './form/FormLayout';
import FormSection from './form/FormSection';
import { IdCardIcon, MapPinIcon, PhoneIcon, PlusIcon, UserIcon } from './icons';
import { useEntityForm } from '../hooks/useEntityForm';
import { CLIENT_TYPE_DESCRIPTIONS, CLIENT_TYPE_SELECT_OPTIONS } from '../utils/clientTypes';
import { cameroonE164, formatPhone, isPlausiblePhone, phoneDigits } from '../utils/phone';
import { clientErrorField } from '../utils/clientApiErrors';
import { validateEmail } from '../utils/email';

/** Valeurs d'un formulaire vierge (création). */
export const EMPTY_CLIENT = {
  name: '',
  // Choix explicite de la catégorie : aucune n'est présumée.
  type: '',
  phone: '',
  phone_2: '',
  email: '',
  country: 'Cameroun',
  region: '',
  city: '',
  street: '',
  niu: '',
  rccm: '',
  cni_number: '',
};

// Libellés repris dans le récapitulatif des erreurs (ordre du formulaire).
const FIELD_LABELS = {
  name: 'Nom',
  type: 'Catégorie',
  phone: 'Téléphone',
  phone_2: 'Second numéro',
  email: 'E-mail',
  street: 'Adresse',
  city: 'Ville',
  region: 'Région',
  country: 'Pays',
  niu: 'NIU',
  rccm: 'RCCM',
  cni_number: 'Numéro de CNI',
};

// Identité légale : envoyée comme le serveur l'enregistre (NIU sans espaces, majuscules).
const NIU_MESSAGE = 'Le NIU doit contenir 14 caractères (lettres et chiffres).';
const normalizeNiu = (value) => String(value ?? '').replace(/\s+/g, '').toUpperCase();
const LEGAL_NORMALIZERS = {
  niu: normalizeNiu,
  rccm: (value) => String(value ?? '').trim().toUpperCase(),
  cni_number: (value) => String(value ?? '').trim().toUpperCase(),
};
const normalizeField = (key, value) =>
  LEGAL_NORMALIZERS[key] ? LEGAL_NORMALIZERS[key](value) : typeof value === 'string' ? value.trim() : value;

function validateNiu(value) {
  const niu = normalizeNiu(value);
  return !niu || /^[A-Z0-9]{14}$/.test(niu) || NIU_MESSAGE;
}

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

const maxLength = (value, label) => ({ value, message: `${label} ne doit pas dépasser ${value} caractères.` });

/** Création : les champs vides ne sont pas envoyés, l'API garde ses valeurs par défaut. */
function buildPayload(values, withSecondPhone) {
  const payload = {};
  Object.entries(values).forEach(([key, value]) => {
    if (key === 'phone_2' && !withSecondPhone) return;
    const text = normalizeField(key, value);
    if (text) payload[key] = text;
  });
  return payload;
}

/**
 * Modification : seuls les champs modifiés partent (PUT partiel). Un champ vidé
 * est envoyé vide pour être effacé ; un second numéro retiré aussi.
 */
function buildChanges(values, dirtyFields, withSecondPhone) {
  const changes = {};
  Object.keys(dirtyFields).forEach((key) => {
    if (!dirtyFields[key]) return;
    changes[key] = key === 'phone_2' && !withSecondPhone ? '' : normalizeField(key, String(values[key] ?? ''));
  });
  return changes;
}

const LABELS = {
  create: { submit: 'Créer le client', saving: 'Création…', failure: 'Impossible de créer le client.' },
  edit: { submit: 'Enregistrer les modifications', saving: 'Enregistrement…', failure: 'Impossible d’enregistrer les modifications.' },
};

/** Aide sous un champ téléphone : aperçu du numéro tel qu'il sera enregistré. */
function phoneHint(value, fallback) {
  const e164 = cameroonE164(value);
  return e164 ? (
    <>
      Sera enregistré : <span className="font-medium tabular-nums text-slate-700">{formatPhone(e164)}</span>
    </>
  ) : (
    fallback
  );
}

/**
 * Formulaire client, commun à la création et à la modification (ossature :
 * useEntityForm + FormLayout).
 *
 * @param {Object} props
 * @param {'create'|'edit'} props.mode
 * @param {string} props.title
 * @param {import('react').ReactNode} props.description
 * @param {{ label: string, to?: string, state?: Object }[]} props.breadcrumb - Dernier élément : la page courante.
 * @param {Object} [props.defaultValues=EMPTY_CLIENT]
 * @param {(payload: Object) => Promise<Object>} props.save - Envoie le client (mutateAsync).
 * @param {(client: Object|null) => void} props.onSaved - null : rien n'avait changé.
 * @param {() => void} props.onLeave - Annuler ou abandonner la saisie.
 * @param {Object} [props.draft] - Création : brouillon « Continuer plus tard » (useFormDraft).
 */
export default function ClientForm({ mode, title, description, breadcrumb, defaultValues = EMPTY_CLIENT, save, onSaved, onLeave, draft }) {
  const labels = LABELS[mode];
  const [showSecondPhone, setShowSecondPhone] = useState(Boolean(defaultValues.phone_2));

  const form = useEntityForm({
    defaultValues,
    fieldLabels: FIELD_LABELS,
    failureMessage: labels.failure,
    buildPayload: (values, { dirtyFields }) => {
      if (mode === 'create') return buildPayload(values, showSecondPhone);
      const changes = buildChanges(values, dirtyFields, showSecondPhone);
      return Object.keys(changes).length > 0 ? changes : null;
    },
    // Une erreur sur le second numéro alors qu'il est masqué s'affiche en haut.
    errorField: (message) => {
      const field = clientErrorField(message);
      return field === 'phone_2' && !showSecondPhone ? null : field;
    },
    save,
    onSaved,
    onLeave,
    draft,
  });
  const {
    register,
    watch,
    setFocus,
    setValue,
    formState: { errors },
  } = form.methods;

  const phone = watch('phone');
  const phone2 = watch('phone_2');

  function removeSecondPhone() {
    setValue('phone_2', '', { shouldDirty: true });
    setShowSecondPhone(false);
  }

  return (
    <FormLayout
      form={form}
      title={title}
      description={description}
      breadcrumb={breadcrumb}
      legend="Informations du client"
      submitLabel={labels.submit}
      savingLabel={labels.saving}
      leaveMessage="Les informations saisies pour ce client seront perdues."
      subject="ce client"
    >
          <FormSection
            id="identite"
            icon={<UserIcon className="h-5 w-5" />}
            title="Identité"
            description="Raison sociale ou nom complet, et la relation avec FORTRANS."
          >
            <div className="sm:col-span-2">
              <FormInput
                label="Nom"
                name="name"
                required
                autoFocus
                placeholder="Ex : PULLMAN TRANSIT"
                autoComplete="organization"
                maxLength={255}
                hint="Doit être unique : deux clients ne peuvent pas porter le même nom."
                register={register}
                error={errors.name}
                rules={{
                  required: 'Le nom du client est requis.',
                  validate: (value) => value.trim().length >= 2 || 'Le nom doit contenir au moins 2 caractères.',
                  maxLength: maxLength(255, 'Le nom'),
                }}
              />
            </div>
            <FormSelect
              label="Catégorie"
              name="type"
              required
              placeholder="Choisir une catégorie"
              options={CLIENT_TYPE_SELECT_OPTIONS}
              hint={CLIENT_TYPE_DESCRIPTIONS[watch('type')] ?? 'Intermédiaire, importateur / exportateur, hinterland ou particulier.'}
              register={register}
              error={errors.type}
              rules={{ required: 'La catégorie est requise.' }}
            />
          </FormSection>

          <FormSection
            id="contact"
            icon={<PhoneIcon className="h-5 w-5" />}
            title="Contact"
            description="Facultatif. Les numéros sont enregistrés au format international."
          >
            <div className="sm:col-span-2 grid gap-4 sm:grid-cols-2">
              <div>
                <FormInput
                  label="Téléphone"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="699 00 11 22"
                  maxLength={30}
                  hint={phoneHint(phone, 'Sans indicatif, le numéro est considéré camerounais (+237).')}
                  register={register}
                  error={errors.phone}
                  rules={{
                    validate: (value) =>
                      !value.trim() || isPlausiblePhone(value) || 'Numéro invalide. Exemples : 699 00 11 22 ou +237 699 00 11 22.',
                  }}
                />
                {/* Sous le premier numéro, sur toutes les largeurs d'écran. */}
                {!showSecondPhone && phone.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowSecondPhone(true);
                      requestAnimationFrame(() => setFocus('phone_2'));
                    }}
                    className={`mt-1 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 ${FOCUS_RING}`}
                  >
                    <PlusIcon className="h-4 w-4" />
                    Ajouter un second numéro
                  </button>
                )}
              </div>
              <FormInput
                label="E-mail"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="contact@entreprise.cm"
                maxLength={255}
                register={register}
                error={errors.email}
                rules={{
                  validate: (value) => validateEmail(value),
                }}
              />
            </div>

            {showSecondPhone ? (
              <div className="sm:col-span-2 grid items-start gap-4 sm:grid-cols-2">
                <div>
                  <FormInput
                    label="Second numéro"
                    name="phone_2"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="677 00 11 22"
                    maxLength={30}
                    hint={phoneHint(phone2, 'Un second numéro au maximum.')}
                    register={register}
                    error={errors.phone_2}
                    rules={{
                      validate: (value) => {
                        if (!value.trim()) return true;
                        if (!phone.trim()) return 'Renseignez d’abord le premier numéro.';
                        if (!isPlausiblePhone(value)) return 'Numéro invalide. Exemples : 677 00 11 22 ou +237 677 00 11 22.';
                        const same = (cameroonE164(value) ?? phoneDigits(value)) === (cameroonE164(phone) ?? phoneDigits(phone));
                        return !same || 'Le second numéro doit être différent du premier.';
                      },
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={removeSecondPhone}
                  className={`min-h-11 cursor-pointer justify-self-start rounded-lg px-3 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:mt-6 ${FOCUS_RING}`}
                >
                  Retirer ce numéro
                </button>
              </div>
            ) : null}
          </FormSection>

          <FormSection
            id="adresse"
            icon={<MapPinIcon className="h-5 w-5" />}
            title="Adresse"
            description="Facultatif. Sert à situer le client pour les enlèvements et livraisons."
          >
            <div className="sm:col-span-2">
              <FormTextarea
                label="Adresse"
                name="street"
                rows={2}
                autoComplete="street-address"
                placeholder="Ex : Rue Joss, Bonanjo"
                maxLength={255}
                register={register}
                error={errors.street}
                rules={{ maxLength: maxLength(255, "L'adresse") }}
              />
            </div>
            <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
              <FormInput
                label="Ville"
                name="city"
                autoComplete="address-level2"
                placeholder="Ex : Douala"
                maxLength={100}
                register={register}
                error={errors.city}
                rules={{ maxLength: maxLength(100, 'La ville') }}
              />
              <FormInput
                label="Région"
                name="region"
                autoComplete="address-level1"
                placeholder="Ex : Littoral"
                maxLength={100}
                register={register}
                error={errors.region}
                rules={{ maxLength: maxLength(100, 'La région') }}
              />
              <FormInput
                label="Pays"
                name="country"
                autoComplete="country-name"
                maxLength={100}
                register={register}
                error={errors.country}
                rules={{ maxLength: maxLength(100, 'Le pays') }}
              />
            </div>
          </FormSection>

          <FormSection
            id="identite-legale"
            icon={<IdCardIcon className="h-5 w-5" />}
            title="Identité légale"
            description="Facultatif à la saisie. Exigée à l’émission d’une facture : NIU et RCCM pour une entreprise, numéro de CNI pour un particulier."
            last
          >
            <FormInput
              label="NIU"
              name="niu"
              placeholder="Ex : M012345678901A"
              maxLength={20}
              autoCapitalize="characters"
              spellCheck={false}
              inputClassName="font-mono uppercase tracking-wide"
              register={register}
              error={errors.niu}
              hint="Numéro d’identifiant unique : 14 lettres et chiffres."
              rules={{ validate: validateNiu }}
            />
            <FormInput
              label="RCCM"
              name="rccm"
              placeholder="Ex : RC/DLA/2015/B/1234"
              maxLength={40}
              autoCapitalize="characters"
              spellCheck={false}
              inputClassName="font-mono uppercase"
              register={register}
              error={errors.rccm}
              rules={{ maxLength: maxLength(40, 'Le RCCM') }}
            />
            <FormInput
              label="Numéro de CNI"
              name="cni_number"
              placeholder="Pour un particulier"
              maxLength={20}
              autoCapitalize="characters"
              spellCheck={false}
              inputClassName="font-mono uppercase"
              register={register}
              error={errors.cni_number}
              rules={{ maxLength: maxLength(20, 'Le numéro de CNI') }}
            />
          </FormSection>

    </FormLayout>
  );
}
