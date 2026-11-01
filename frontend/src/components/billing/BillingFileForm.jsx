import { useEffect, useId, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import FormInput from '../FormInput';
import ClientSelect from '../ClientSelect';
import BookingSelect from '../BookingSelect';
import FormLayout from '../form/FormLayout';
import FormSection from '../form/FormSection';
import { ContainerIcon, ShieldIcon, UsersIcon } from '../icons';
import { useEntityForm } from '../../hooks/useEntityForm';
import { useBooking } from '../../hooks/useBookings';
import { getContainers } from '../../services/containerService';
import { idsFromText, idsToText, parseAmount } from '../../utils/billing';
import { FOCUS_RING } from './billingUi';

/**
 * Valeurs d'un formulaire vierge. Les conteneurs sont gardés en texte (« 5,12 ») : un brouillon n'accepte
 * que des valeurs simples. Le numéro DEB, le statut et la date d'ouverture ne sont jamais saisis.
 */
export const EMPTY_FILE = {
  client_id: '',
  booking_id: '',
  container_ids: '',
  legacy_ref: '',
  bl_number: '',
  vessel: '',
  shipping_agent: '',
  goods_description: '',
  customs_regime: '',
  clearance_place: '',
  taxable_value: '',
  repertoire_number: '',
  ct_number: '',
};

// Longueurs maximales : mêmes bornes que le serveur (validations/billingFileValidation.js).
const TEXT_FIELDS = {
  legacy_ref: 30,
  bl_number: 60,
  vessel: 100,
  shipping_agent: 100,
  goods_description: 300,
  customs_regime: 60,
  clearance_place: 100,
  repertoire_number: 40,
  ct_number: 40,
};
const UPPER_FIELDS = ['legacy_ref', 'bl_number'];

/** Valeurs de la fiche reprises dans le formulaire de modification. */
export function fileToValues(file) {
  const values = { ...EMPTY_FILE };
  Object.keys(TEXT_FIELDS).forEach((field) => {
    values[field] = file[field] ?? '';
  });
  values.client_id = file.client_id ?? '';
  values.booking_id = file.booking_id ?? '';
  values.container_ids = idsToText((file.containers ?? []).map((container) => container.id));
  values.taxable_value = file.taxable_value == null ? '' : String(file.taxable_value);
  return values;
}

/** Valeur telle que l'API l'attend : identifiants en nombres, textes nettoyés (vide = null). */
function toApi(field, value) {
  if (field === 'client_id') return Number(value);
  if (field === 'booking_id') return value ? Number(value) : null;
  if (field === 'container_ids') return idsFromText(value);
  if (field === 'taxable_value') return String(value ?? '').trim() ? parseAmount(value) : null;
  const text = String(value ?? '').trim();
  if (!text) return null;
  return UPPER_FIELDS.includes(field) ? text.toUpperCase() : text;
}

/** Création : les champs renseignés seulement. */
function buildPayload(values) {
  const payload = {};
  Object.keys(EMPTY_FILE).forEach((field) => {
    const value = toApi(field, values[field]);
    if (value !== null && !(Array.isArray(value) && value.length === 0)) payload[field] = value;
  });
  return payload;
}

/** Modification : seuls les champs modifiés partent (PUT partiel) ; les conteneurs, en entier. */
function buildChanges(values, dirtyFields) {
  const changes = {};
  Object.keys(dirtyFields).forEach((field) => {
    if (dirtyFields[field] && field in EMPTY_FILE) changes[field] = toApi(field, values[field]);
  });
  return Object.keys(changes).length > 0 ? changes : null;
}

// Refus du serveur qui vise un champ : affiché sous ce champ.
function serverField(message) {
  // « Le dossier doit être au nom du client du booking … » vise le client (le booking reste juste).
  if (/client du booking|client of (the )?booking/i.test(message)) return 'client_id';
  if (/conteneur|container/i.test(message)) return 'container_ids';
  if (/booking/i.test(message)) return 'booking_id';
  if (/client/i.test(message)) return 'client_id';
  if (/ancien numéro|former/i.test(message)) return 'legacy_ref';
  if (/valeur imposable|taxable/i.test(message)) return 'taxable_value';
  return null;
}

/**
 * Cases des conteneurs du booking choisi (cibles de 44 px) ; la valeur est la liste d'identifiants en texte.
 */
function ContainerChecklist({ bookingId, value, onChange, error }) {
  const { t } = useTranslation('billing');
  const ids = useId();
  const selected = idsFromText(value);
  // Conteneurs du booking (100 au plus par booking) ; aucune requête tant qu'aucun booking n'est choisi.
  const { data, isLoading, isError } = useQuery({
    queryKey: ['containers', { booking_id: String(bookingId), limit: 100 }],
    queryFn: () => getContainers({ booking_id: bookingId, limit: 100 }),
    enabled: Boolean(bookingId),
  });
  const containers = bookingId ? (data?.containers ?? []) : [];
  const toggle = (id) => onChange(idsToText(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]));
  const errorId = `${ids}-erreur`;

  let body;
  if (!bookingId) body = <p className="text-sm text-slate-500">{t('fileForm.containersChooseBooking')}</p>;
  else if (isLoading) body = <p className="text-sm text-slate-500" role="status">{t('fileForm.containersLoading')}</p>;
  else if (isError) body = <p className="text-sm text-red-700" role="alert">{t('fileForm.containersError')}</p>;
  else if (containers.length === 0) body = <p className="text-sm text-slate-500">{t('fileForm.containersNone')}</p>;
  else {
    body = (
      <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm tabular-nums text-slate-600" aria-live="polite">
            {t('fileForm.containersSelected', { count: selected.length })}
          </p>
          <button
            type="button"
            onClick={() => onChange(selected.length === containers.length ? '' : idsToText(containers.map((c) => c.id)))}
            className={`min-h-11 cursor-pointer rounded-lg px-3 text-sm font-medium text-slate-700 underline-offset-2 hover:underline ${FOCUS_RING}`}
          >
            {selected.length === containers.length ? t('fileForm.selectNone') : t('fileForm.selectAll')}
          </button>
        </div>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {containers.map((container) => {
            const checked = selected.includes(container.id);
            return (
              <li key={container.id}>
                <label
                  className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors has-focus-visible:ring-2 has-focus-visible:ring-slate-400 ${
                    checked ? 'border-slate-400 bg-slate-50' : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(container.id)}
                    className="h-4 w-4 cursor-pointer rounded border-slate-300 text-slate-900 focus:outline-none"
                  />
                  <span className="font-mono font-medium tracking-wide text-slate-900">{container.container_number}</span>
                  <span className="ml-auto text-xs text-slate-500">{container.type}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </>
    );
  }

  return (
    <fieldset id="container_ids" tabIndex={-1} aria-describedby={error ? errorId : undefined} className="flex flex-col gap-2 focus:outline-none">
      <legend className="text-sm font-medium text-slate-700">{t('fileForm.containers')}</legend>
      <p className="text-xs text-slate-500">{t('fileForm.containersHint')}</p>
      {body}
      {error && (
        <p id={errorId} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/**
 * Formulaire d'un dossier DEB, commun à la création et à la modification (modèle BookingForm). Choisir un
 * booking impose son client (un dossier rattaché à un booking est à son nom, le serveur reste juge) et
 * propose ses conteneurs.
 */
export default function BillingFileForm({ mode, title, description, breadcrumb, defaultValues = EMPTY_FILE, save, onSaved, onLeave, draft }) {
  const { t } = useTranslation('billing');
  const creating = mode === 'create';
  const fieldLabels = {
    client_id: t('fileForm.client'),
    booking_id: t('fileForm.booking'),
    container_ids: t('fileForm.containers'),
    legacy_ref: t('fileForm.legacyRef'),
    bl_number: t('fileForm.bl'),
    vessel: t('fileForm.vessel'),
    shipping_agent: t('fileForm.agent'),
    goods_description: t('fileForm.goods'),
    customs_regime: t('fileForm.regime'),
    clearance_place: t('fileForm.clearance'),
    taxable_value: t('fileForm.taxable'),
    repertoire_number: t('fileForm.repertoire'),
    ct_number: t('fileForm.ct'),
  };

  const form = useEntityForm({
    defaultValues,
    fieldLabels,
    failureMessage: t(creating ? 'fileForm.failureCreate' : 'fileForm.failureEdit'),
    buildPayload: (values, { dirtyFields }) => (creating ? buildPayload(values) : buildChanges(values, dirtyFields)),
    errorField: serverField,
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

  const bookingId = watch('booking_id');
  const booking = useBooking(bookingId || null);

  // Nouveau booking : ses conteneurs remplacent la sélection ; son client remplace celui qui était choisi.
  const previousBooking = useRef(bookingId);
  useEffect(() => {
    if (String(previousBooking.current ?? '') === String(bookingId ?? '')) return;
    previousBooking.current = bookingId;
    if (getValues('container_ids')) setValue('container_ids', '', { shouldDirty: true });
  }, [bookingId, getValues, setValue]);
  const bookingClient = bookingId ? booking.data?.client_id : null;
  useEffect(() => {
    if (bookingClient && String(getValues('client_id') ?? '') !== String(bookingClient)) {
      setValue('client_id', bookingClient, { shouldDirty: true, shouldValidate: true });
    }
  }, [bookingClient, getValues, setValue]);
  const clientFromBooking = Boolean(bookingClient) && String(watch('client_id')) === String(bookingClient);

  const textInput = (name, labelKey, { autoFocus = false, mono = false, hint } = {}) => (
    <FormInput
      label={t(labelKey)}
      name={name}
      maxLength={TEXT_FIELDS[name]}
      autoFocus={autoFocus}
      spellCheck={mono ? false : undefined}
      autoCapitalize={UPPER_FIELDS.includes(name) ? 'characters' : undefined}
      inputClassName={mono ? 'font-mono uppercase tracking-wide' : undefined}
      hint={hint}
      register={register}
      error={errors[name]}
      rules={{
        validate: (value) => String(value ?? '').trim().length <= TEXT_FIELDS[name] || t('fileForm.tooLong', { max: TEXT_FIELDS[name] }),
      }}
    />
  );

  return (
    <FormLayout
      form={form}
      title={title}
      description={description}
      breadcrumb={breadcrumb}
      legend={t('fileForm.legend')}
      submitLabel={t(creating ? 'fileForm.submitCreate' : 'fileForm.submitEdit')}
      savingLabel={t(creating ? 'fileForm.savingCreate' : 'fileForm.savingEdit')}
      leaveMessage={t('fileForm.leaveMessage')}
      subject={t('fileForm.subject')}
    >
      <FormSection id="parties" icon={<UsersIcon className="h-5 w-5" />} title={t('fileForm.parties')} description={t('fileForm.partiesHint')}>
        <div className="sm:col-span-2">
          <Controller
            name="booking_id"
            control={control}
            render={({ field, fieldState }) => (
              <BookingSelect
                value={field.value}
                onChange={(next) => {
                  field.onChange(next ?? '');
                  field.onBlur();
                }}
                hint={t('fileForm.bookingHint')}
                error={fieldState.error?.message}
              />
            )}
          />
        </div>
        <div className="sm:col-span-2">
          <Controller
            name="client_id"
            control={control}
            rules={{
              required: t('fileForm.clientRequired'),
              validate: (value) => !bookingClient || String(value) === String(bookingClient) || t('fileForm.clientNotBooking'),
            }}
            render={({ field, fieldState }) => (
              <ClientSelect
                required
                value={field.value}
                onChange={(next) => {
                  field.onChange(next ?? '');
                  field.onBlur();
                }}
                hint={clientFromBooking ? t('fileForm.clientFromBooking') : undefined}
                error={fieldState.error?.message}
              />
            )}
          />
        </div>
        <div className="sm:col-span-2">
          <Controller
            name="container_ids"
            control={control}
            render={({ field, fieldState }) => (
              <ContainerChecklist bookingId={bookingId} value={field.value} onChange={field.onChange} error={fieldState.error?.message} />
            )}
          />
        </div>
        <div className="sm:col-span-2">{textInput('legacy_ref', 'fileForm.legacyRef', { mono: true, hint: t('fileForm.legacyRefHint') })}</div>
      </FormSection>

      <FormSection id="expedition" icon={<ContainerIcon className="h-5 w-5" />} title={t('fileForm.shipment')} description={t('fileForm.shipmentHint')}>
        {textInput('bl_number', 'fileForm.bl', { mono: true })}
        {textInput('vessel', 'fileForm.vessel')}
        {textInput('shipping_agent', 'fileForm.agent')}
        {textInput('clearance_place', 'fileForm.clearance')}
        <div className="sm:col-span-2">{textInput('goods_description', 'fileForm.goods')}</div>
      </FormSection>

      <FormSection id="douane" icon={<ShieldIcon className="h-5 w-5" />} title={t('fileForm.customs')} description={t('fileForm.customsHint')} last>
        {textInput('customs_regime', 'fileForm.regime')}
        <FormInput
          label={t('fileForm.taxable')}
          name="taxable_value"
          inputMode="numeric"
          inputClassName="tabular-nums"
          register={register}
          error={errors.taxable_value}
          rules={{ validate: (value) => !String(value ?? '').trim() || parseAmount(value) !== null || t('lineDialog.amountInvalid') }}
        />
        {textInput('repertoire_number', 'fileForm.repertoire')}
        {textInput('ct_number', 'fileForm.ct')}
      </FormSection>
    </FormLayout>
  );
}
