import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Modal from '../Modal';
import { useToast } from '../../context/ToastContext';
import { useSaveSetting, useSettingHistory } from '../../hooks/useBilling';
import { formatLongDate } from '../../i18n/format';
import { effectiveRate, isValidNiu, normalizeNiu, parsePercentToBp, parseWholeNumber } from '../../utils/billing';
import { DialogActions, ErrorSummary, Field, FormError, INPUT, SECONDARY_BUTTON, TextInput, useDialogForm, useGuardedClose } from './billingUi';
import { formatPercent, percentInput, summarizeSetting } from './settingFormat';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const THRESHOLDS = ['unpaid_days', 'missing_receipt_days', 'caution_days'];
// Identité légale : champ, longueur maximale, obligatoire.
const IDENTITY_FIELDS = [
  ['company_name', 150, true],
  ['legal_form', 30, false],
  ['niu', 20, true],
  ['rccm', 40, true],
  ['address', 255, true],
  ['city', 100, true],
  ['phone', 30, false],
  ['email', 255, false],
  ['bank_name', 100, false],
  ['bank_account', 50, false],
  ['invoice_footer', 500, false],
];

// Aide au remplissage du navigateur pour l'identité de l'entreprise.
const AUTOCOMPLETE = { company_name: 'organization', address: 'street-address', city: 'address-level2' };

/** Libellés des champs d'un paramètre, dans l'ordre du formulaire (récapitulatif des erreurs). */
function fieldLabels(key, t) {
  const effective = { effective_from: t('settings.dialog.effectiveFrom') };
  switch (key) {
    case 'vat':
      return { base: t('settings.vat.base'), additional: t('settings.vat.additional'), ...effective };
    case 'alert_thresholds':
      return { ...Object.fromEntries(THRESHOLDS.map((field) => [field, t(`settings.thresholds.${field}`)])), ...effective };
    case 'legal_identity':
      return { ...Object.fromEntries(IDENTITY_FIELDS.map(([field]) => [field, t(`settings.identity.${field}`)])), ...effective };
    default:
      return { date: t('settings.start.date') };
  }
}

function defaultsFor(key, value, today) {
  switch (key) {
    case 'vat':
      return { base: percentInput(value.base_rate_bp), additional: String(value.additional_pct), effective_from: today };
    case 'alert_thresholds':
      return { ...Object.fromEntries(THRESHOLDS.map((field) => [field, String(value[field])])), effective_from: today };
    case 'legal_identity':
      return { ...Object.fromEntries(IDENTITY_FIELDS.map(([field]) => [field, value[field] ?? ''])), effective_from: today };
    default:
      return { date: value.date };
  }
}

function buildValue(key, values) {
  switch (key) {
    case 'vat':
      return { base_rate_bp: parsePercentToBp(values.base), additional_pct: parseWholeNumber(values.additional, { min: 0, max: 100 }) };
    case 'alert_thresholds':
      return Object.fromEntries(THRESHOLDS.map((field) => [field, parseWholeNumber(values[field], { min: 1, max: 365 })]));
    case 'legal_identity':
      return Object.fromEntries(
        IDENTITY_FIELDS.map(([field]) => {
          const text = String(values[field] ?? '').trim();
          if (field === 'niu') return [field, normalizeNiu(text)];
          if (field === 'rccm') return [field, text.toUpperCase()];
          return [field, text];
        })
      );
    default:
      return { date: values.date };
  }
}

/**
 * Nouvelle version datée d'un paramètre (admin). La date de démarrage prend effet aujourd'hui ; les autres
 * paramètres à la date d'effet choisie (aujourd'hui ou plus tard).
 */
export function SettingDialog({ open, settingKey, entry, today, title, onClose }) {
  const { t } = useTranslation('billing');
  const ids = useId();
  const { showToast } = useToast();
  const save = useSaveSetting();
  const [formError, setFormError] = useState(null);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setFocus,
    formState: { errors, isSubmitting, isDirty, submitCount },
  } = useDialogForm();
  const guard = useGuardedClose(isDirty, onClose);
  const labels = fieldLabels(settingKey, t);

  useEffect(() => {
    if (!open || !entry) return;
    setFormError(null);
    reset(defaultsFor(settingKey, entry.value, today));
  }, [open, entry, settingKey, today, reset]);

  async function onSubmit(values) {
    setFormError(null);
    try {
      await save.mutateAsync({
        key: settingKey,
        value: buildValue(settingKey, values),
        effectiveFrom: settingKey === 'billing_start_date' ? today : values.effective_from,
      });
      showToast(t('settings.saved'));
      onClose();
    } catch (err) {
      setFormError(err.message);
    }
  }

  const id = (name) => `${ids}-${name}`;
  const text = (name, label, { rules, hint, error = errors[name]?.message, required = false, ...props } = {}) => (
    <Field key={name} id={id(name)} label={label} required={required} hint={hint} error={error}>
      {(aria) => <TextInput id={id(name)} error={error} {...aria} {...props} {...register(name, rules)} />}
    </Field>
  );

  const base = watch('base');
  const additional = watch('additional');
  const previewBp = parsePercentToBp(base);
  const previewAdditional = parseWholeNumber(additional, { min: 0, max: 100 });

  return (
    <Modal open={open} title={title} onClose={guard.requestClose} busy={isSubmitting} size={settingKey === 'legal_identity' ? 'xl' : 'md'}>
      <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <FormError message={formError} />
        <ErrorSummary errors={errors} labels={labels} submitCount={submitCount} onSelect={(name) => setFocus(name)} />

        {settingKey === 'vat' && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              {text('base', t('settings.vat.base'), {
                required: true,
                hint: t('settings.vat.baseHint'),
                inputMode: 'decimal',
                maxLength: 6,
                className: 'tabular-nums',
                rules: { validate: (v) => parsePercentToBp(v) !== null || t('settings.vat.baseInvalid') },
              })}
              {text('additional', t('settings.vat.additional'), {
                required: true,
                hint: t('settings.vat.additionalHint'),
                inputMode: 'numeric',
                maxLength: 3,
                className: 'tabular-nums',
                rules: { validate: (v) => parseWholeNumber(v, { min: 0, max: 100 }) !== null || t('settings.vat.additionalInvalid') },
              })}
            </div>
            <p data-testid="vat-preview" aria-live="polite" className="flex items-baseline justify-between gap-3 rounded-lg bg-slate-50 px-4 py-3 ring-1 ring-slate-200">
              <span className="text-sm text-slate-600">{t('settings.vat.effective')}</span>
              <span className="text-xl font-semibold tabular-nums text-slate-900">
                {previewBp !== null && previewAdditional !== null
                  ? formatPercent(effectiveRate({ base_rate_bp: previewBp, additional_pct: previewAdditional }))
                  : t('common.noValue')}
              </span>
            </p>
          </>
        )}

        {settingKey === 'alert_thresholds' &&
          THRESHOLDS.map((field) =>
            text(field, t(`settings.thresholds.${field}`), {
              required: true,
              hint: t('settings.thresholds.invalid'),
              inputMode: 'numeric',
              maxLength: 3,
              className: 'tabular-nums',
              rules: { validate: (v) => parseWholeNumber(v, { min: 1, max: 365 }) !== null || t('settings.thresholds.invalid') },
            })
          )}

        {settingKey === 'legal_identity' && (
          <div className="grid gap-4 sm:grid-cols-2">
            {IDENTITY_FIELDS.map(([field, max, required]) => {
              const rules = {
                validate: (value) => {
                  const v = String(value ?? '').trim();
                  if (field === 'niu') return isValidNiu(v) || t('settings.identity.niuInvalid');
                  if (required && v.length < 2) return t('settings.identity.required');
                  if (v.length > max) return t('settings.identity.tooLong', { max });
                  if (field === 'email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return t('settings.identity.emailInvalid');
                  return true;
                },
              };
              if (field === 'invoice_footer') {
                const error = errors[field]?.message;
                return (
                  <div key={field} className="sm:col-span-2">
                    <Field id={id(field)} label={t(`settings.identity.${field}`)} error={error}>
                      {(aria) => (
                        <textarea
                          id={id(field)}
                          rows={2}
                          maxLength={max}
                          className={`${INPUT} ${error ? 'border-red-400 focus-visible:ring-red-300' : 'border-slate-300 focus-visible:ring-slate-400'}`}
                          {...aria}
                          {...register(field, rules)}
                        />
                      )}
                    </Field>
                  </div>
                );
              }
              return text(field, t(`settings.identity.${field}`), {
                required,
                rules,
                maxLength: max,
                ...(['niu', 'rccm'].includes(field) ? { className: 'font-mono uppercase', spellCheck: false, autoCapitalize: 'characters' } : {}),
                ...(field === 'email' ? { type: 'email', inputMode: 'email', autoComplete: 'email' } : {}),
                ...(field === 'phone' ? { type: 'tel', inputMode: 'tel', autoComplete: 'tel' } : {}),
                ...(AUTOCOMPLETE[field] ? { autoComplete: AUTOCOMPLETE[field] } : {}),
              });
            })}
          </div>
        )}

        {settingKey === 'billing_start_date' &&
          text('date', t('settings.start.date'), {
            required: true,
            type: 'date',
            min: today,
            hint: t('settings.start.hint'),
            // Démarrage immédiat permis (aujourd'hui), jamais dans le passé.
            rules: { validate: (v) => (DAY.test(v ?? '') && v >= today) || t('settings.start.notPast') },
          })}

        {settingKey !== 'billing_start_date' &&
          text('effective_from', t('settings.dialog.effectiveFrom'), {
            required: true,
            type: 'date',
            min: today,
            hint: t('settings.dialog.effectiveFromHint'),
            rules: { validate: (v) => (DAY.test(v ?? '') && v >= today) || t('settings.dialog.effectiveFromInvalid') },
          })}

        <DialogActions onCancel={guard.requestClose} busy={isSubmitting} guard={guard} />
      </form>
    </Modal>
  );
}

/** Versions d'un paramètre, la plus récente d'abord : programmée, en vigueur, anciennes. */
export function SettingHistoryDialog({ open, settingKey, today, title, onClose }) {
  const { t } = useTranslation('billing');
  const history = useSettingHistory(settingKey, open);
  const versions = history.data ?? [];
  const currentId = versions.find((version) => version.effective_from <= today)?.id;

  return (
    <Modal open={open} title={title} onClose={onClose} size="lg">
      {history.isLoading ? (
        <div role="status" aria-label={t('settings.loading')} className="space-y-2">
          {[0, 1, 2].map((row) => (
            <div key={row} className="h-14 motion-safe:animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      ) : history.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {history.error?.message || t('common.loadError')}
        </p>
      ) : versions.length === 0 ? (
        <p className="text-sm text-slate-600">{t('settings.history.empty')}</p>
      ) : (
        <ol className="space-y-2">
          {versions.map((version) => {
            const scheduled = version.effective_from > today;
            return (
              <li key={version.id} className="rounded-lg px-4 py-3 ring-1 ring-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-900">{formatLongDate(version.effective_from)}</span>
                  {(scheduled || version.id === currentId) && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
                        scheduled ? 'bg-sky-50 text-sky-800 ring-sky-600/20' : 'bg-emerald-50 text-emerald-800 ring-emerald-600/20'
                      }`}
                    >
                      {t(scheduled ? 'settings.history.scheduled' : 'settings.history.current')}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm wrap-break-word text-slate-700">{summarizeSetting(settingKey, version.value)}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {version.created_by_name ? t('settings.history.by', { name: version.created_by_name }) : t('settings.history.initial')}
                </p>
              </li>
            );
          })}
        </ol>
      )}
      <div className="mt-5 flex justify-end">
        <button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
          {t('actions.close')}
        </button>
      </div>
    </Modal>
  );
}
