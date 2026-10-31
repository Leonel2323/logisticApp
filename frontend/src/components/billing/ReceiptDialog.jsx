import { useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Modal from '../Modal';
import { useToast } from '../../context/ToastContext';
import { useCreateReceipt } from '../../hooks/useBilling';
import { PAYMENT_METHODS, formatAmount, parseAmount } from '../../utils/billing';
import { todayInDouala } from '../../utils/date';
import { DialogActions, ErrorSummary, Field, FormError, SelectInput, TextInput, useDialogForm, useGuardedClose } from './billingUi';

// Refus du serveur qui vise un champ : affiché sous ce champ, pas en bandeau.
function serverField(message) {
  if (/montant|amount|remboursement|trop-perçu|refund|overpayment/i.test(message)) return 'amount';
  if (/référence|reference/i.test(message)) return 'reference';
  if (/mode de paiement|payment method/i.test(message)) return 'method';
  if (/date/i.test(message)) return 'received_on';
  return null;
}

/** Sortes que le dossier accepte : provision (ouvert ou facturé), règlement (facturé), remboursement (trop-perçu). */
export function availableKinds(file, payment) {
  const kinds = [];
  if (file.status === 'ouvert' || file.status === 'facture') kinds.push('provision');
  if (file.status === 'facture') kinds.push('reglement');
  if ((payment?.to_refund ?? 0) > 0) kinds.push('remboursement');
  return kinds;
}

/**
 * Saisie d'un encaissement depuis la fiche d'un dossier (responsables). Le serveur juge : sorte permise par le
 * statut, plafond d'un remboursement, date non future. Le formulaire propose seulement ce qui est permis.
 * @param {{ open: boolean, file: Object, payment: Object, onClose: () => void }} props
 */
export default function ReceiptDialog({ open, file, payment, onClose }) {
  const { t } = useTranslation('billing');
  const ids = useId();
  const { showToast } = useToast();
  const create = useCreateReceipt();
  const [formError, setFormError] = useState(null);
  const kinds = useMemo(() => availableKinds(file, payment), [file, payment]);
  const defaultKind = file.status === 'facture' && payment?.balance > 0 ? 'reglement' : (kinds[0] ?? '');
  const empty = useMemo(
    () => ({ kind: defaultKind, amount: '', received_on: todayInDouala(), method: '', reference: '', note: '' }),
    [defaultKind]
  );
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setFocus,
    watch,
    formState: { errors, isSubmitting, isDirty, submitCount },
  } = useDialogForm(empty);
  const guard = useGuardedClose(isDirty, onClose);
  const kind = watch('kind');
  const method = watch('method');
  const maxRefund = payment?.to_refund ?? 0;
  const labels = {
    kind: t('receipts.dialog.kind'),
    amount: t('receipts.dialog.amount'),
    received_on: t('receipts.dialog.date'),
    method: t('receipts.dialog.method'),
    reference: t('receipts.dialog.reference'),
  };

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    reset({ ...empty, received_on: todayInDouala(), amount: defaultKind === 'reglement' ? String(payment.balance) : '' });
  }, [open, empty, defaultKind, payment, reset]);

  async function onSubmit(values) {
    setFormError(null);
    const payload = {
      kind: values.kind,
      amount: parseAmount(values.amount),
      received_on: values.received_on,
      method: values.method,
    };
    if (values.reference.trim()) payload.reference = values.reference.trim();
    if (values.note.trim()) payload.note = values.note.trim();
    try {
      const { receipt } = await create.mutateAsync({ fileId: file.id, data: payload });
      showToast(t('receipts.dialog.saved', { kind: t(`receiptKinds.${receipt.kind}`), amount: formatAmount(receipt.amount) }));
      onClose();
    } catch (err) {
      const field = serverField(err.message ?? '');
      if (field) setError(field, { type: 'server', message: err.message }, { shouldFocus: true });
      else setFormError(err.message);
    }
  }

  const field = (name) => `${ids}-${name}`;

  return (
    <Modal
      open={open}
      title={t('receipts.dialog.title')}
      description={t('receipts.dialog.description', { number: file.number, client: file.client.name })}
      onClose={guard.requestClose}
      busy={isSubmitting}
      size="lg"
    >
      <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <FormError message={formError} />
        <ErrorSummary errors={errors} labels={labels} submitCount={submitCount} onSelect={(name) => setFocus(name)} />
        <Field
          id={field('kind')}
          label={t('receipts.dialog.kind')}
          required
          hint={kind ? t(`receipts.dialog.kindHint.${kind}`, { max: formatAmount(maxRefund) }) : undefined}
          error={errors.kind?.message}
        >
          {(aria) => (
            <SelectInput
              id={field('kind')}
              error={errors.kind}
              {...aria}
              {...register('kind', { validate: (value) => kinds.includes(value) || t('receipts.dialog.kindRequired') })}
            >
              {kinds.map((value) => (
                <option key={value} value={value}>
                  {t(`receiptKinds.${value}`)}
                </option>
              ))}
            </SelectInput>
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={field('amount')} label={t('receipts.dialog.amount')} required error={errors.amount?.message}>
            {(aria) => (
              <TextInput
                id={field('amount')}
                inputMode="numeric"
                autoComplete="off"
                className="tabular-nums"
                error={errors.amount}
                {...aria}
                {...register('amount', {
                  validate: (value) => {
                    const amount = parseAmount(value);
                    if (!amount) return t('receipts.dialog.amountInvalid');
                    if (kind === 'remboursement' && amount > maxRefund) return t('receipts.dialog.amountMax', { max: formatAmount(maxRefund) });
                    return true;
                  },
                })}
              />
            )}
          </Field>
          <Field id={field('date')} label={t('receipts.dialog.date')} required error={errors.received_on?.message}>
            {(aria) => (
              <TextInput
                id={field('date')}
                type="date"
                max={todayInDouala()}
                error={errors.received_on}
                {...aria}
                {...register('received_on', {
                  validate: (value) => {
                    if (!value) return t('receipts.dialog.dateRequired');
                    return value <= todayInDouala() || t('receipts.dialog.dateFuture');
                  },
                })}
              />
            )}
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={field('method')} label={t('receipts.dialog.method')} required error={errors.method?.message}>
            {(aria) => (
              <SelectInput
                id={field('method')}
                error={errors.method}
                {...aria}
                {...register('method', { validate: (value) => PAYMENT_METHODS.includes(value) || t('receipts.dialog.methodRequired') })}
              >
                <option value="">{t('receipts.dialog.methodPlaceholder')}</option>
                {PAYMENT_METHODS.map((value) => (
                  <option key={value} value={value}>
                    {t(`paymentMethods.${value}`)}
                  </option>
                ))}
              </SelectInput>
            )}
          </Field>
          <Field
            id={field('reference')}
            label={t('receipts.dialog.reference')}
            required={Boolean(method) && method !== 'especes'}
            hint={t('receipts.dialog.referenceHint')}
            error={errors.reference?.message}
          >
            {(aria) => (
              <TextInput
                id={field('reference')}
                maxLength={60}
                autoComplete="off"
                spellCheck={false}
                className="font-mono"
                error={errors.reference}
                {...aria}
                {...register('reference', {
                  validate: (value, values) => values.method === 'especes' || values.method === '' || value.trim() !== '' || t('receipts.dialog.referenceRequired'),
                })}
              />
            )}
          </Field>
        </div>
        <Field id={field('note')} label={t('receipts.dialog.note')} error={errors.note?.message}>
          {(aria) => <TextInput id={field('note')} maxLength={300} autoComplete="off" error={errors.note} {...aria} {...register('note')} />}
        </Field>
        <DialogActions onCancel={guard.requestClose} busy={isSubmitting} guard={guard} submitLabel={t('receipts.dialog.save')} />
      </form>
    </Modal>
  );
}
