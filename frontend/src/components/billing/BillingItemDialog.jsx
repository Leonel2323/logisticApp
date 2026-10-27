import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Modal from '../Modal';
import { useToast } from '../../context/ToastContext';
import { useAccounts, useCreateBillingItem, useUpdateBillingItem } from '../../hooks/useBilling';
import { NATURES, RECEIPT_TYPES, accountsForNature, parseWholeNumber } from '../../utils/billing';
import { LockIcon } from '../icons';
import { DialogActions, ErrorSummary, Field, FormError, SelectInput, TextInput, useDialogForm, useGuardedClose } from './billingUi';

const EMPTY = { code: '', label: '', nature: '', account_number: '', allowed_receipt_types: [], default_price: '', active: true };
const CODE_PATTERN = /^[A-Z0-9_]{2,30}$/;
// Champs figés dès qu'un libellé a servi (même règle que le serveur et la base).
const LOCKED_FIELDS = ['code', 'nature', 'account_number', 'allowed_receipt_types'];

const asArray = (value) => (Array.isArray(value) ? value : value ? [value] : []);
const orderedReceipts = (value) => RECEIPT_TYPES.filter((type) => asArray(value).includes(type));
const priceText = (value) => (value == null ? '' : String(value));

/** Valeurs telles que le serveur les enregistre ; un libellé utilisé garde ses champs figés. */
function normalized(values, locked) {
  const next = {
    code: values.code.trim().toUpperCase(),
    label: values.label.trim(),
    nature: values.nature,
    account_number: values.account_number,
    allowed_receipt_types: values.nature === 'prestation' ? [] : orderedReceipts(values.allowed_receipt_types),
    default_price: values.default_price.trim() ? parseWholeNumber(values.default_price, { min: 0 }) : null,
    active: Boolean(values.active),
  };
  if (locked) LOCKED_FIELDS.forEach((field) => { next[field] = locked[field]; });
  return next;
}

// Refus du serveur qui vise un champ : affiché sous ce champ. « Libellé déjà utilisé » vise la fiche entière.
function serverField(message) {
  if (/déjà utilisé :|already used:/i.test(message)) return null;
  if (/code (de|du) libellé|item code/i.test(message)) return 'code';
  if (/libellé « .+ » existe déjà|item « .+ » already exists|^le libellé|^the label/i.test(message)) return 'label';
  if (/types? de pièce|document/i.test(message)) return 'allowed_receipt_types';
  if (/prix|price/i.test(message)) return 'default_price';
  if (/compte|account/i.test(message)) return 'account_number';
  if (/nature/i.test(message)) return 'nature';
  return null;
}

/**
 * Création ou modification d'un libellé du catalogue (admin). La nature décide du compte proposé et des
 * pièces justificatives ; un libellé déjà utilisé ne change plus que de libellé, de prix et de statut.
 */
export default function BillingItemDialog({ open, item = null, onClose }) {
  const { t } = useTranslation('billing');
  const ids = useId();
  const { showToast } = useToast();
  const create = useCreateBillingItem();
  const update = useUpdateBillingItem();
  const accounts = useAccounts(open);
  const editing = Boolean(item);
  const locked = editing && item.locked_at ? item : null;
  const [formError, setFormError] = useState(null);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    setError,
    getValues,
    setFocus,
    formState: { errors, isSubmitting, isDirty, submitCount },
  } = useDialogForm(EMPTY);
  const guard = useGuardedClose(isDirty, onClose);
  const labels = {
    code: t('items.dialog.code'),
    label: t('items.dialog.label'),
    nature: t('items.dialog.nature'),
    account_number: t('items.dialog.account'),
    default_price: t('items.dialog.price'),
    allowed_receipt_types: t('items.dialog.receipts'),
  };

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    reset(
      item
        ? {
            code: item.code,
            label: item.label,
            nature: item.nature,
            account_number: item.account_number,
            allowed_receipt_types: item.allowed_receipt_types ?? [],
            default_price: priceText(item.default_price),
            active: item.active,
          }
        : EMPTY
    );
  }, [open, item, reset]);

  const nature = watch('nature');
  const options = useMemo(() => accountsForNature(accounts.data, nature), [accounts.data, nature]);

  // Changement de nature : un compte d'une autre classe est retiré ; s'il n'en reste qu'un, il est choisi.
  const previousNature = useRef(null);
  useEffect(() => {
    if (!open || locked) return;
    if (previousNature.current === null) {
      previousNature.current = nature;
      return;
    }
    if (previousNature.current === nature) return;
    previousNature.current = nature;
    const current = getValues('account_number');
    if (!options.some((account) => account.account_number === current)) {
      setValue('account_number', options.length === 1 ? options[0].account_number : '', { shouldDirty: true });
    }
    if (nature === 'prestation') setValue('allowed_receipt_types', []);
  }, [open, locked, nature, options, getValues, setValue]);

  useEffect(() => {
    if (!open) previousNature.current = null;
  }, [open]);

  async function onSubmit(values) {
    setFormError(null);
    const next = normalized(values, locked);
    let payload;
    if (editing) {
      const before = normalized(
        { ...EMPTY, ...item, allowed_receipt_types: item.allowed_receipt_types ?? [], default_price: priceText(item.default_price) },
        locked
      );
      payload = Object.fromEntries(
        Object.entries(next).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key]))
      );
      if (Object.keys(payload).length === 0) {
        onClose();
        return;
      }
    } else {
      payload = { ...next };
      delete payload.active;
      if (payload.default_price === null) delete payload.default_price;
    }
    try {
      const saved = editing ? await update.mutateAsync({ id: item.id, data: payload }) : await create.mutateAsync(payload);
      showToast(t(editing ? 'items.updated' : 'items.created', { label: saved.label }));
      onClose();
    } catch (err) {
      const field = serverField(err.message ?? '');
      if (field) setError(field, { type: 'server', message: err.message }, { shouldFocus: field !== 'allowed_receipt_types' });
      else setFormError(err.message);
    }
  }

  const field = (name) => `${ids}-${name}`;
  const receiptsError = errors.allowed_receipt_types?.message;

  return (
    <Modal
      open={open}
      title={t(editing ? 'items.dialog.editTitle' : 'items.dialog.createTitle')}
      description={t('items.dialog.description')}
      onClose={guard.requestClose}
      busy={isSubmitting}
      size="xl"
    >
      <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
        {locked && (
          <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
            <LockIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {t('items.dialog.lockedNotice')}
          </p>
        )}
        <FormError message={formError} />
        <ErrorSummary errors={errors} labels={labels} submitCount={submitCount} onSelect={(name) => setFocus(name)} />

        <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Field id={field('code')} label={t('items.dialog.code')} required hint={t('items.dialog.codeHint')} error={errors.code?.message}>
            {(aria) => (
              <TextInput
                id={field('code')}
                maxLength={30}
                autoCapitalize="characters"
                spellCheck={false}
                disabled={Boolean(locked)}
                className="font-mono uppercase"
                error={errors.code}
                {...aria}
                {...register('code', {
                  validate: (value) => locked || CODE_PATTERN.test(value.trim().toUpperCase()) || t('items.dialog.codeInvalid'),
                })}
              />
            )}
          </Field>
          <Field id={field('label')} label={t('items.dialog.label')} required error={errors.label?.message}>
            {(aria) => (
              <TextInput
                id={field('label')}
                maxLength={120}
                error={errors.label}
                {...aria}
                {...register('label', {
                  validate: (value) => {
                    const length = value.trim().length;
                    return (length >= 2 && length <= 120) || t('items.dialog.labelLength');
                  },
                })}
              />
            )}
          </Field>
        </div>

        <fieldset aria-describedby={errors.nature ? field('nature-erreur') : undefined}>
          <legend className="text-sm font-medium text-slate-700">
            {t('items.dialog.nature')}
            <span className="text-red-600" aria-hidden="true">
              {' '}
              *
            </span>
          </legend>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
            {NATURES.map((value) => (
              <label
                key={value}
                className={`flex min-h-11 cursor-pointer gap-3 rounded-lg p-3 ring-1 transition has-checked:bg-slate-50 has-checked:ring-2 has-checked:ring-slate-900 has-focus-visible:outline-2 has-focus-visible:outline-offset-[3px] has-focus-visible:outline-slate-500 has-disabled:cursor-not-allowed has-disabled:opacity-70 ${
                  errors.nature ? 'ring-red-400' : 'ring-slate-300 hover:ring-slate-400'
                }`}
              >
                <input
                  type="radio"
                  value={value}
                  disabled={Boolean(locked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-slate-900"
                  {...register('nature', { validate: (v) => locked || NATURES.includes(v) || t('items.dialog.natureRequired') })}
                />
                <span className="flex flex-col">
                  <span className="text-sm font-medium text-slate-900">{t(`natures.${value}`)}</span>
                  <span className="text-xs text-slate-600">{t(`natureHints.${value}`)}</span>
                </span>
              </label>
            ))}
          </div>
          {errors.nature && (
            <p id={field('nature-erreur')} role="alert" className="mt-1.5 text-sm text-red-700">
              {errors.nature.message}
            </p>
          )}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Field
            id={field('account')}
            label={t('items.dialog.account')}
            required
            hint={nature && !accounts.isLoading && options.length === 0 ? t('items.dialog.noAccount') : t('items.dialog.accountHint')}
            error={errors.account_number?.message}
          >
            {(aria) => (
              <SelectInput
                id={field('account')}
                disabled={Boolean(locked) || !nature}
                error={errors.account_number}
                {...aria}
                {...register('account_number', {
                  validate: (value) => locked || options.some((a) => a.account_number === value) || t('items.dialog.accountRequired'),
                })}
              >
                <option value="">{t('items.dialog.accountPlaceholder')}</option>
                {(locked ? [{ account_number: item.account_number, name: '' }] : options).map((account) => (
                  <option key={account.account_number} value={account.account_number}>
                    {account.name ? `${account.account_number} — ${account.name}` : account.account_number}
                  </option>
                ))}
              </SelectInput>
            )}
          </Field>
          <Field id={field('price')} label={t('items.dialog.price')} hint={t('items.dialog.priceHint')} error={errors.default_price?.message}>
            {(aria) => (
              <TextInput
                id={field('price')}
                inputMode="numeric"
                maxLength={20}
                className="tabular-nums"
                error={errors.default_price}
                {...aria}
                {...register('default_price', {
                  validate: (value) => !value.trim() || parseWholeNumber(value, { min: 0 }) !== null || t('items.dialog.priceInvalid'),
                })}
              />
            )}
          </Field>
        </div>

        {nature && nature !== 'prestation' && (
          <fieldset aria-describedby={receiptsError ? field('receipts-erreur') : field('receipts-aide')}>
            <legend className="text-sm font-medium text-slate-700">
              {t('items.dialog.receipts')}
              <span className="text-red-600" aria-hidden="true">
                {' '}
                *
              </span>
            </legend>
            <div className="mt-1.5 grid gap-1 sm:grid-cols-2">
              {RECEIPT_TYPES.map((type) => (
                <label key={type} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-slate-50 has-focus-visible:bg-slate-50 has-focus-visible:ring-2 has-focus-visible:ring-slate-400 has-disabled:cursor-not-allowed">
                  <input
                    type="checkbox"
                    value={type}
                    disabled={Boolean(locked)}
                    className="h-4 w-4 shrink-0 accent-slate-900"
                    {...register('allowed_receipt_types', {
                      validate: (value) =>
                        locked || getValues('nature') === 'prestation' || asArray(value).length > 0 || t('items.dialog.receiptsRequired'),
                    })}
                  />
                  <span className="text-sm text-slate-800">{t(`receiptTypes.${type}`)}</span>
                </label>
              ))}
            </div>
            {receiptsError ? (
              <p id={field('receipts-erreur')} role="alert" className="mt-1.5 text-sm text-red-700">
                {receiptsError}
              </p>
            ) : (
              <p id={field('receipts-aide')} className="mt-1.5 text-xs text-slate-500">
                {t('items.dialog.receiptsHint')}
              </p>
            )}
          </fieldset>
        )}

        {editing && (
          <label htmlFor={field('active')} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-1">
            <input id={field('active')} type="checkbox" className="h-4 w-4 shrink-0 accent-slate-900" {...register('active')} />
            <span className="text-sm text-slate-800">{t('items.dialog.active')}</span>
          </label>
        )}

        <DialogActions onCancel={guard.requestClose} busy={isSubmitting} guard={guard} />
      </form>
    </Modal>
  );
}
