import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import Modal from '../Modal';
import Combobox from '../Combobox';
import { useToast } from '../../context/ToastContext';
import { useAddFileLine, useBillingItems, useThirdParties, useUpdateFileLine } from '../../hooks/useBilling';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { AMOUNT_MAX, PAID_FROM, formatAmount, parseAmount } from '../../utils/billing';
import { todayInDouala } from '../../utils/date';
import { LockIcon } from '../icons';
import { DialogActions, ErrorSummary, Field, FormError, NatureBadge, SelectInput, TextInput, useDialogForm, useGuardedClose } from './billingUi';

const EMPTY = {
  item_id: '',
  quantity: '1',
  unit_price: '',
  estimated_amount: '',
  actual_amount: '',
  third_party_id: '',
  receipt_type: '',
  receipt_ref: '',
  receipt_date: '',
  paid_from: '',
  recovered_at: '',
};
const QUANTITY_MAX = 9999;
const text = (value) => (value == null ? '' : String(value));
const trimmed = (value) => String(value ?? '').trim();
const amountOrNull = (value) => (trimmed(value) ? parseAmount(value) : null);

/** Ligne de l'API → valeurs du formulaire (pas de null dans un champ). */
function lineToValues(line) {
  return Object.fromEntries(Object.keys(EMPTY).map((field) => [field, text(line[field] ?? (field === 'quantity' ? 1 : ''))]));
}

/** Champs envoyés pour la nature du libellé, tels que le serveur les attend (vide = null). */
function toPayload(values, nature) {
  const common = { estimated_amount: amountOrNull(values.estimated_amount) };
  if (nature === 'prestation') {
    return { ...common, quantity: Number(trimmed(values.quantity)), unit_price: amountOrNull(values.unit_price) };
  }
  const receiptRef = trimmed(values.receipt_ref);
  return {
    ...common,
    third_party_id: values.third_party_id ? Number(values.third_party_id) : null,
    actual_amount: amountOrNull(values.actual_amount),
    receipt_type: values.receipt_type || null,
    receipt_ref: receiptRef || null,
    receipt_date: values.receipt_date || null,
    paid_from: values.paid_from || null,
    recovered_at: nature === 'caution' ? values.recovered_at || null : null,
  };
}

// Refus du serveur qui vise un champ : affiché sous ce champ.
function serverField(message) {
  if (/tiers|third party/i.test(message)) return 'third_party_id';
  if (/montant réel|actual amount/i.test(message)) return 'actual_amount';
  if (/date de la pièce|document date/i.test(message)) return 'receipt_date';
  if (/pièce|document/i.test(message)) return 'receipt_type';
  if (/récup|recover/i.test(message)) return 'recovered_at';
  if (/prix unitaire|unit price|montant de la ligne|line amount/i.test(message)) return 'unit_price';
  if (/quantité|quantity/i.test(message)) return 'quantity';
  if (/prévu|estimated/i.test(message)) return 'estimated_amount';
  return null;
}

/**
 * Tiers payés : recherche côté serveur (la liste n'est pas bornée), actifs seulement pour un nouveau choix.
 * Le tiers déjà choisi garde son nom, même s'il n'apparaît pas dans les résultats.
 */
function useThirdPartyOptions(open, selectedLabel) {
  const [query, setQuery] = useState('');
  const search = useDebouncedValue(query.trim(), 250);
  const result = useThirdParties(open ? { search: search || undefined, active: 'true', limit: 20 } : { active: 'true', limit: 20 });
  const options = (result.data?.third_parties ?? []).map((tp) => ({ value: String(tp.id), label: tp.name, hint: tp.code }));
  return { options, loading: result.isFetching || query.trim() !== search, onSearch: setQuery, selectedLabel };
}

/**
 * Ajout ou modification d'une ligne d'un dossier ouvert. La nature vient du libellé du catalogue (jamais choisie) ;
 * une prestation se chiffre quantité × prix, un débours ou une caution porte son tiers et sa pièce.
 * @param {{ open: boolean, fileId: number, line?: object|null, group: 'prestation'|'outlay', onClose: () => void }} props
 */
export default function BillingLineDialog({ open, fileId, line = null, group, onClose }) {
  const { t } = useTranslation('billing');
  const ids = useId();
  const { showToast } = useToast();
  const add = useAddFileLine();
  const update = useUpdateFileLine();
  const editing = Boolean(line);
  const [formError, setFormError] = useState(null);
  const [thirdPartyLabel, setThirdPartyLabel] = useState(null);
  const itemsQuery = useBillingItems({ limit: 100 });
  const {
    register,
    handleSubmit,
    reset,
    watch,
    control,
    setValue,
    setError,
    setFocus,
    formState: { errors, isSubmitting, isDirty, submitCount },
  } = useDialogForm(EMPTY);
  const guard = useGuardedClose(isDirty, onClose);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setThirdPartyLabel(line?.third_party_name ?? null);
    reset(line ? lineToValues(line) : EMPTY);
  }, [open, line, reset]);

  // Libellés proposés : ceux du groupe (prestations ou débours et cautions), actifs ; en modification, celui de la ligne.
  const items = useMemo(() => (itemsQuery.data?.billing_items ?? []).filter((item) => (group === 'prestation' ? item.nature === 'prestation' : item.nature !== 'prestation')), [itemsQuery.data, group]);
  const itemId = watch('item_id');
  const item = editing
    ? { id: line.item_id, label: line.label, nature: line.nature, account_number: line.account_number, allowed_receipt_types: line.allowed_receipt_types ?? [] }
    : items.find((candidate) => String(candidate.id) === String(itemId));
  const nature = item?.nature ?? (group === 'prestation' ? 'prestation' : null);
  const isService = nature === 'prestation';
  const thirdParties = useThirdPartyOptions(open && !isService, thirdPartyLabel);

  const values = watch();
  const quantity = Number(trimmed(values.quantity));
  const unitPrice = amountOrNull(values.unit_price);
  const lineTotal = isService && Number.isInteger(quantity) && unitPrice !== null ? quantity * unitPrice : null;

  const labels = {
    item_id: t('lineDialog.item'),
    third_party_id: t('lineDialog.thirdParty'),
    quantity: t('lineDialog.quantity'),
    unit_price: t('lineDialog.unitPrice'),
    estimated_amount: t('lineDialog.estimated'),
    actual_amount: t('lineDialog.actual'),
    receipt_type: t('lineDialog.receiptType'),
    receipt_ref: t('lineDialog.receiptRef'),
    receipt_date: t('lineDialog.receiptDate'),
    recovered_at: t('lineDialog.recoveredAt'),
  };

  const focusField = useCallback(
    (name) => {
      setFocus(name);
      if (document.activeElement?.id !== `${ids}-${name}`) document.getElementById(`${ids}-${name}`)?.focus();
    },
    [ids, setFocus]
  );

  async function onSubmit(formValues) {
    setFormError(null);
    const next = toPayload(formValues, nature);
    let payload = next;
    if (editing) {
      const before = toPayload(lineToValues(line), nature);
      payload = Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== before[key]));
      if (Object.keys(payload).length === 0) {
        onClose();
        return;
      }
    } else {
      payload = { item_id: Number(formValues.item_id), ...Object.fromEntries(Object.entries(next).filter(([, value]) => value !== null)) };
    }
    try {
      const saved = editing
        ? await update.mutateAsync({ fileId, lineId: line.id, data: payload })
        : await add.mutateAsync({ fileId, data: payload });
      showToast(t(editing ? 'lineDialog.updated' : 'lineDialog.added', { label: saved.label }));
      onClose();
    } catch (err) {
      const field = serverField(err.message ?? '');
      if (field && field in labels) setError(field, { type: 'server', message: err.message });
      else setFormError(err.message);
      if (field) requestAnimationFrame(() => focusField(field));
    }
  }

  const field = (name) => `${ids}-${name}`;
  const today = todayInDouala();
  const amountRule = { validate: (value) => !trimmed(value) || parseAmount(value) !== null || t('lineDialog.amountInvalid') };
  const allowed = item?.allowed_receipt_types ?? [];
  const receiptList = allowed.map((type) => t(`receiptTypes.${type}`)).join(', ');

  return (
    <Modal
      open={open}
      title={t(editing ? 'lineDialog.editTitle' : 'lineDialog.createTitle')}
      description={t('lineDialog.description')}
      onClose={guard.requestClose}
      busy={isSubmitting}
      size="lg"
    >
      <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
        <FormError message={formError} />
        <ErrorSummary errors={errors} labels={labels} submitCount={submitCount} onSelect={focusField} />

        {editing ? (
          <div className="rounded-lg bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
              <LockIcon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              {line.label}
            </p>
            <p className="mt-1 text-xs text-slate-600">{t('lineDialog.itemLocked')}</p>
          </div>
        ) : (
          <Controller
            name="item_id"
            control={control}
            rules={{ required: t('lineDialog.itemRequired') }}
            render={({ field: itemField, fieldState }) => (
              <Combobox
                id={field('item_id')}
                label={t('lineDialog.item')}
                required
                value={String(itemField.value ?? '')}
                selectedLabel={items.find((candidate) => String(candidate.id) === String(itemField.value))?.label ?? null}
                options={items.filter((candidate) => candidate.active).map((candidate) => ({ value: String(candidate.id), label: candidate.label, hint: candidate.code }))}
                loading={itemsQuery.isLoading}
                onChange={(next) => {
                  itemField.onChange(next);
                  itemField.onBlur();
                  const chosen = items.find((candidate) => String(candidate.id) === String(next));
                  if (chosen?.nature === 'prestation' && chosen.default_price != null && !trimmed(values.unit_price)) {
                    setValue('unit_price', String(chosen.default_price), { shouldDirty: true });
                  }
                  setValue('receipt_type', '');
                }}
                placeholder={t('lineDialog.itemPlaceholder')}
                emptyMessage={t('lineDialog.itemEmpty')}
                error={fieldState.error?.message}
              />
            )}
          />
        )}

        {item && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <NatureBadge nature={item.nature} />
            <span>{t('lineDialog.nature', { nature: t(`natures.${item.nature}`), account: item.account_number ?? '—' })}</span>
            {!isService && receiptList && <span className="basis-full">{t('lineDialog.receiptsAccepted', { list: receiptList })}</span>}
          </div>
        )}

        {isService ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id={field('quantity')} label={t('lineDialog.quantity')} required error={errors.quantity?.message}>
              {(aria) => (
                <TextInput
                  id={field('quantity')}
                  inputMode="numeric"
                  className="tabular-nums"
                  error={errors.quantity}
                  {...aria}
                  {...register('quantity', {
                    validate: (value) => {
                      const number = Number(trimmed(value));
                      return (Number.isInteger(number) && number >= 1 && number <= QUANTITY_MAX) || t('lineDialog.quantityInvalid');
                    },
                  })}
                />
              )}
            </Field>
            <Field id={field('unit_price')} label={t('lineDialog.unitPrice')} required error={errors.unit_price?.message}>
              {(aria) => (
                <TextInput
                  id={field('unit_price')}
                  inputMode="numeric"
                  className="tabular-nums"
                  error={errors.unit_price}
                  {...aria}
                  {...register('unit_price', {
                    validate: (value, all) => {
                      if (!trimmed(value)) return t('lineDialog.unitPriceRequired');
                      const price = parseAmount(value);
                      if (price === null) return t('lineDialog.amountInvalid');
                      const qty = Number(trimmed(all.quantity));
                      return !Number.isInteger(qty) || qty * price <= AMOUNT_MAX || t('lineDialog.amountInvalid');
                    },
                  })}
                />
              )}
            </Field>
            <p className="flex items-baseline justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200 sm:col-span-2" aria-live="polite">
              <span className="text-slate-600">{t('lineDialog.lineTotal')}</span>
              <span className="font-semibold tabular-nums text-slate-900">{formatAmount(lineTotal) ?? '—'}</span>
            </p>
          </div>
        ) : (
          nature && (
            <>
              <Controller
                name="third_party_id"
                control={control}
                rules={{ required: t('lineDialog.thirdPartyRequired') }}
                render={({ field: tpField, fieldState }) => (
                  <Combobox
                    id={field('third_party_id')}
                    label={t('lineDialog.thirdParty')}
                    required
                    value={String(tpField.value ?? '')}
                    selectedLabel={thirdParties.selectedLabel}
                    options={thirdParties.options}
                    onSearch={thirdParties.onSearch}
                    loading={thirdParties.loading}
                    onChange={(next) => {
                      setThirdPartyLabel(thirdParties.options.find((option) => option.value === next)?.label ?? null);
                      tpField.onChange(next);
                      tpField.onBlur();
                    }}
                    placeholder={t('lineDialog.thirdPartyPlaceholder')}
                    emptyMessage={t('lineDialog.thirdPartyEmpty')}
                    error={fieldState.error?.message}
                  />
                )}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id={field('actual_amount')} label={t('lineDialog.actual')} hint={t('lineDialog.actualHint')} error={errors.actual_amount?.message}>
                  {(aria) => (
                    <TextInput
                      id={field('actual_amount')}
                      inputMode="numeric"
                      className="tabular-nums"
                      error={errors.actual_amount}
                      {...aria}
                      {...register('actual_amount', {
                        validate: (value, all) => {
                          if (!trimmed(value)) return !(all.receipt_type || trimmed(all.receipt_ref)) || t('lineDialog.receiptNeedsAmount');
                          return parseAmount(value) !== null || t('lineDialog.amountInvalid');
                        },
                      })}
                    />
                  )}
                </Field>
                <Field id={field('estimated_amount')} label={t('lineDialog.estimated')} hint={t('lineDialog.estimatedHint')} error={errors.estimated_amount?.message}>
                  {(aria) => (
                    <TextInput
                      id={field('estimated_amount')}
                      inputMode="numeric"
                      className="tabular-nums"
                      error={errors.estimated_amount}
                      {...aria}
                      {...register('estimated_amount', amountRule)}
                    />
                  )}
                </Field>
              </div>

              <fieldset className="flex flex-col gap-4 rounded-lg border border-slate-200 p-4">
                <legend className="px-1 text-sm font-semibold text-slate-800">{t('lineDialog.receipt')}</legend>
                <p className="-mt-2 text-xs text-slate-500">{t('lineDialog.receiptHint')}</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id={field('receipt_type')} label={t('lineDialog.receiptType')} error={errors.receipt_type?.message}>
                    {(aria) => (
                      <SelectInput
                        id={field('receipt_type')}
                        error={errors.receipt_type}
                        {...aria}
                        {...register('receipt_type', {
                          validate: (value, all) => Boolean(value) === Boolean(trimmed(all.receipt_ref)) || t('lineDialog.receiptTogether'),
                          deps: ['receipt_ref', 'actual_amount'],
                        })}
                      >
                        <option value="">{t('lineDialog.receiptTypeNone')}</option>
                        {allowed.map((type) => (
                          <option key={type} value={type}>
                            {t(`receiptTypes.${type}`)}
                          </option>
                        ))}
                      </SelectInput>
                    )}
                  </Field>
                  <Field id={field('receipt_ref')} label={t('lineDialog.receiptRef')} error={errors.receipt_ref?.message}>
                    {(aria) => (
                      <TextInput
                        id={field('receipt_ref')}
                        maxLength={60}
                        spellCheck={false}
                        className="font-mono"
                        error={errors.receipt_ref}
                        {...aria}
                        {...register('receipt_ref', {
                          validate: (value, all) => Boolean(trimmed(value)) === Boolean(all.receipt_type) || t('lineDialog.receiptTogether'),
                        })}
                      />
                    )}
                  </Field>
                  <Field id={field('receipt_date')} label={t('lineDialog.receiptDate')} error={errors.receipt_date?.message}>
                    {(aria) => (
                      <TextInput
                        id={field('receipt_date')}
                        type="date"
                        max={today}
                        error={errors.receipt_date}
                        {...aria}
                        {...register('receipt_date', {
                          validate: (value, all) => {
                            if (!value) return true;
                            if (value > today) return t('lineDialog.futureDate');
                            return Boolean(trimmed(all.receipt_ref)) || t('lineDialog.dateNeedsRef');
                          },
                        })}
                      />
                    )}
                  </Field>
                  <Field id={field('paid_from')} label={t('lineDialog.paidFrom')} hint={t('lineDialog.paidFromHint')}>
                    {(aria) => (
                      <SelectInput id={field('paid_from')} {...aria} {...register('paid_from')}>
                        <option value="">{t('lineDialog.paidFromNone')}</option>
                        {PAID_FROM.map((mode) => (
                          <option key={mode} value={mode}>
                            {t(`paidFrom.${mode}`)}
                          </option>
                        ))}
                      </SelectInput>
                    )}
                  </Field>
                </div>
              </fieldset>

              {nature === 'caution' && (
                <Field id={field('recovered_at')} label={t('lineDialog.recoveredAt')} hint={t('lineDialog.recoveredHint')} error={errors.recovered_at?.message}>
                  {(aria) => (
                    <TextInput
                      id={field('recovered_at')}
                      type="date"
                      max={today}
                      error={errors.recovered_at}
                      {...aria}
                      {...register('recovered_at', {
                        validate: (value, all) => {
                          if (!value) return true;
                          if (value > today) return t('lineDialog.futureDate');
                          return Boolean(trimmed(all.actual_amount)) || t('lineDialog.recoveredNeedsAmount');
                        },
                      })}
                    />
                  )}
                </Field>
              )}
            </>
          )
        )}

        {isService && (
          <Field id={field('estimated_amount')} label={t('lineDialog.estimated')} hint={t('lineDialog.estimatedHint')} error={errors.estimated_amount?.message}>
            {(aria) => (
              <TextInput
                id={field('estimated_amount')}
                inputMode="numeric"
                className="tabular-nums"
                error={errors.estimated_amount}
                {...aria}
                {...register('estimated_amount', amountRule)}
              />
            )}
          </Field>
        )}

        <DialogActions
          onCancel={guard.requestClose}
          busy={isSubmitting}
          submitLabel={editing ? undefined : t('lineDialog.submitCreate')}
          guard={guard}
        />
      </form>
    </Modal>
  );
}
