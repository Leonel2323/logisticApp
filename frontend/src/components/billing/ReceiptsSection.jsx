import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import ReasonDialog from '../ReasonDialog';
import StatusBadge from '../StatusBadge';
import ReceiptDialog, { availableKinds } from './ReceiptDialog';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useReverseReceipt } from '../../hooks/useBilling';
import { BanknoteIcon, PlusIcon, XIcon } from '../icons';
import { FOCUS_RING, PRIMARY_BUTTON, PaymentBadge } from './billingUi';
import { formatAmount } from '../../utils/billing';
import { formatDate, formatDateTime } from '../../utils/date';

const REVERSE_REASON_MIN = 5;
const REVERSED_COLORS = { annule: 'bg-red-50 text-red-800 ring-red-600/20' };

function Figure({ label, value, tone = 'text-slate-900' }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-slate-600">{label}</dt>
      <dd className={`mt-0.5 whitespace-nowrap text-lg font-semibold tabular-nums ${tone}`}>{formatAmount(value)}</dd>
    </div>
  );
}

/** Chiffres de la situation de paiement : facturé, encaissé net, et ce qui reste (ou ce qu'il faut rendre). */
function PaymentSummary({ file, payment }) {
  const { t } = useTranslation('billing');
  if (file.status === 'ouvert') {
    return (
      <p className="mt-3 text-sm text-slate-600">
        {payment.paid > 0 ? t('receipts.summary.openWithProvisions', { amount: formatAmount(payment.paid) }) : t('receipts.summary.notInvoiced')}
      </p>
    );
  }
  const refund = payment.to_refund > 0;
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
      <Figure label={t('receipts.summary.invoiced')} value={payment.invoiced} />
      <Figure label={t('receipts.summary.received')} value={payment.paid} />
      <Figure
        label={refund ? t('receipts.summary.refundDue') : t('receipts.summary.balance')}
        value={refund ? payment.to_refund : Math.max(0, payment.balance)}
        tone={refund ? 'text-red-700' : payment.balance > 0 ? 'text-amber-800' : 'text-emerald-700'}
      />
    </dl>
  );
}

function ReceiptRow({ receipt, canReverse, onReverse }) {
  const { t } = useTranslation('billing');
  const reversed = Boolean(receipt.reversed_at);
  const refund = receipt.kind === 'remboursement';
  const amount = formatAmount(receipt.amount);
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className={`text-sm font-medium ${reversed ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
            {t(`receiptKinds.${receipt.kind}`)}
            <span className="ml-2 font-normal text-slate-600">{formatDate(receipt.received_on)}</span>
          </p>
          <p className="text-xs text-slate-600">
            {t(`paymentMethods.${receipt.method}`)}
            {receipt.reference && <span className="font-mono"> · {receipt.reference}</span>}
            {receipt.created_by_name && <> · {t('receipts.by', { name: receipt.created_by_name })}</>}
          </p>
          {receipt.note && <p className="mt-0.5 wrap-break-word text-xs text-slate-600">{receipt.note}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`whitespace-nowrap text-sm font-semibold tabular-nums ${reversed ? 'text-slate-500 line-through' : refund ? 'text-red-700' : 'text-emerald-700'}`}>
            {refund ? '−' : '+'}
            {amount}
          </span>
          {reversed && <StatusBadge status="annule" colorMap={REVERSED_COLORS} labelMap={{ annule: t('receipts.reversedBadge') }} />}
          {canReverse && !reversed && (
            <button
              type="button"
              onClick={() => onReverse(receipt)}
              aria-label={t('receipts.reverseLabel', { kind: t(`receiptKinds.${receipt.kind}`).toLowerCase(), amount, date: formatDate(receipt.received_on) })}
              className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-red-700 ring-1 ring-red-300 transition hover:bg-red-50 ${FOCUS_RING}`}
            >
              <XIcon className="h-4 w-4" />
              {t('receipts.reverse')}
            </button>
          )}
        </div>
      </div>
      {reversed && (
        <p className="mt-1 wrap-break-word text-xs text-slate-600">
          {t('receipts.reversedOn', { date: formatDateTime(receipt.reversed_at), name: receipt.reversed_by_name ?? '—', reason: receipt.reverse_reason })}
        </p>
      )}
    </li>
  );
}

/**
 * Encaissements d'un dossier et situation de paiement (calculée par le serveur). Saisie réservée aux responsables,
 * annulation motivée à l'admin ; rien n'est écrit dans la caisse.
 * @param {{ file: Object }} props - fiche du dossier (`receipts`, `payment`)
 */
export default function ReceiptsSection({ file }) {
  const { t } = useTranslation('billing');
  const { can } = useAuth();
  const { showToast } = useToast();
  const reverse = useReverseReceipt();
  const [addOpen, setAddOpen] = useState(false);
  const [target, setTarget] = useState(null);
  const [reverseError, setReverseError] = useState(null);
  const receipts = file.receipts ?? [];
  const payment = file.payment;
  if (!payment) return null;
  const canAdd = can('receipts:create') && availableKinds(file, payment).length > 0;
  const canReverse = can('receipts:reverse');
  if (file.status === 'annule' && receipts.length === 0) return null;

  function confirmReverse(reason) {
    setReverseError(null);
    reverse.mutate(
      { id: target.id, reason },
      {
        onSuccess: () => {
          setTarget(null);
          showToast(t('receipts.reversed'));
        },
        onError: (err) => setReverseError(err.message),
      }
    );
  }

  return (
    <section aria-labelledby="encaissements" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h2 id="encaissements" className="text-base font-semibold text-slate-900">
              {t('receipts.title')} <span className="ml-1 text-sm font-normal tabular-nums text-slate-500">({receipts.length})</span>
            </h2>
            {payment.status && <PaymentBadge status={payment.status} />}
          </div>
          <p className="mt-1 text-sm text-slate-600">{t('receipts.hint')}</p>
        </div>
        {canAdd && (
          <button type="button" onClick={() => setAddOpen(true)} className={`${PRIMARY_BUTTON} w-full sm:w-auto`}>
            <PlusIcon className="h-4 w-4" />
            {t('receipts.add')}
          </button>
        )}
      </div>

      <PaymentSummary file={file} payment={payment} />

      {receipts.length === 0 ? (
        <div className="mt-4 flex items-center gap-3 rounded-lg bg-slate-50 px-4 py-4 text-sm text-slate-600">
          <BanknoteIcon className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
          {t('receipts.empty')}
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
          {receipts.map((receipt) => (
            <ReceiptRow
              key={receipt.id}
              receipt={receipt}
              canReverse={canReverse}
              onReverse={(row) => {
                setReverseError(null);
                setTarget(row);
              }}
            />
          ))}
        </ul>
      )}

      {canAdd && <ReceiptDialog open={addOpen} file={file} payment={payment} onClose={() => setAddOpen(false)} />}

      <ReasonDialog
        open={Boolean(target)}
        title={t('receipts.reverseTitle')}
        description={t('receipts.reverseText')}
        label={t('receipts.reverseReason')}
        confirmLabel={t('receipts.reverse')}
        minLength={REVERSE_REASON_MIN}
        loading={reverse.isPending}
        error={reverseError}
        onConfirm={confirmReverse}
        onCancel={() => setTarget(null)}
      />
    </section>
  );
}
