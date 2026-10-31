import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useCancelInvoice, useInvoice } from '../hooks/useBilling';
import { useFromHere, useOrigin } from '../hooks/useReturnTo';
import { usePdfActions } from '../hooks/usePdfActions';
import Breadcrumbs from '../components/Breadcrumbs';
import NotFound from '../components/NotFound';
import ReasonDialog from '../components/ReasonDialog';
import { FOCUS_RING, InvoiceStatusBadge, ListError, PaymentBadge, PRIMARY_BUTTON, SECONDARY_BUTTON, SpecimenBadge } from '../components/billing/billingUi';
import { AlertIcon, ArrowLeftIcon, BanknoteIcon, DownloadIcon, PrinterIcon, XIcon } from '../components/icons';
import { fetchInvoicePdf } from '../services/billingService';
import { readId } from '../utils/listParams';
import { FILES_PATH, INVOICES_PATH, formatAmount } from '../utils/billing';
import { invoiceFileName } from '../utils/pdfFiles';
import { formatDate, formatDateTime } from '../utils/date';

const CANCEL_REASON_MIN = 5;
const rate = (value, language) => (language === 'fr' ? String(value).replace('.', ',') : String(value));

function Amount({ value, strong = false }) {
  return <span className={`whitespace-nowrap tabular-nums ${strong ? 'font-semibold text-slate-900' : 'text-slate-800'}`}>{formatAmount(value)}</span>;
}

/** Une section de lignes figées : tableau sur grand écran, cartes sur mobile. */
function LineSection({ id, title, lines, outlays }) {
  const { t } = useTranslation('billing');
  if (lines.length === 0) return null;
  const th = 'px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500';
  const thRight = `${th} text-right`;
  const receipt = (line) => (
    <>
      <span className="block text-slate-800">{t(`receiptTypes.${line.receipt_type}`)}</span>
      <span className="font-mono text-xs text-slate-600">
        {line.receipt_ref}
        {line.receipt_date ? ` · ${formatDate(line.receipt_date)}` : ''}
      </span>
    </>
  );

  return (
    <section aria-labelledby={id} className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <h2 id={id} className="border-b border-slate-100 px-4 py-4 text-base font-semibold text-slate-900 sm:px-6">
        {title} <span className="ml-1 text-sm font-normal tabular-nums text-slate-500">({lines.length})</span>
      </h2>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th scope="col" className={th}>{t('invoiceDetail.columns.label')}</th>
              {outlays ? (
                <>
                  <th scope="col" className={th}>{t('invoiceDetail.columns.thirdParty')}</th>
                  <th scope="col" className={th}>{t('invoiceDetail.columns.receipt')}</th>
                </>
              ) : (
                <>
                  <th scope="col" className={thRight}>{t('invoiceDetail.columns.quantity')}</th>
                  <th scope="col" className={thRight}>{t('invoiceDetail.columns.unitPrice')}</th>
                </>
              )}
              <th scope="col" className={thRight}>{t('invoiceDetail.columns.amount')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((line) => (
              <tr key={line.id} className="align-top">
                <td className="px-4 py-3 font-medium text-slate-900">{line.label}</td>
                {outlays ? (
                  <>
                    <td className="px-4 py-3 text-slate-700">{line.third_party_name}</td>
                    <td className="px-4 py-3">{receipt(line)}</td>
                  </>
                ) : (
                  <>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-800">{line.quantity}</td>
                    <td className="px-4 py-3 text-right"><Amount value={line.unit_price} /></td>
                  </>
                )}
                <td className="px-4 py-3 text-right"><Amount value={line.amount} strong /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-slate-100 lg:hidden">
        {lines.map((line) => (
          <li key={line.id} className="px-4 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 wrap-break-word font-medium text-slate-900">{line.label}</p>
              <Amount value={line.amount} strong />
            </div>
            {outlays ? (
              <div className="mt-1 text-sm">
                <p className="text-slate-600">{line.third_party_name}</p>
                {receipt(line)}
              </div>
            ) : (
              <p className="mt-1 text-sm tabular-nums text-slate-600">
                {line.quantity} × {formatAmount(line.unit_price)}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function TotalRow({ label, value, emphasis }) {
  const final = emphasis === 'final';
  return (
    <div
      className={`flex items-baseline justify-between gap-3 ${emphasis === 'strong' ? 'border-t border-slate-200 pt-2' : ''} ${
        final ? 'mt-1 rounded-lg bg-slate-900 px-3 py-2.5 text-white' : ''
      }`}
    >
      <dt className={final ? 'font-semibold' : emphasis ? 'font-semibold text-slate-900' : 'text-slate-600'}>{label}</dt>
      <dd className={`whitespace-nowrap tabular-nums ${final ? 'text-base font-semibold' : emphasis ? 'font-semibold text-slate-900' : 'text-slate-800'}`}>
        {formatAmount(value)}
      </dd>
    </div>
  );
}

/** Montants dans l'ordre de la formule : Prestations TTC + Débours (cautions comprises) − Provisions = Net. */
function Totals({ invoice }) {
  const { t, i18n } = useTranslation('billing');
  const vatRate = invoice.snapshot?.vat?.effective_rate;
  const refund = invoice.net_to_pay < 0;
  return (
    <section aria-labelledby="montants" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 id="montants" className="text-base font-semibold text-slate-900">{t('invoiceDetail.totals.title')}</h2>
      <dl className="mt-4 space-y-2 text-sm">
        {invoice.kind === 'principale' && (
          <>
            <TotalRow label={t('invoiceDetail.totals.servicesHt')} value={invoice.prestations_ht} />
            <TotalRow label={t('invoiceDetail.totals.vat', { rate: rate(vatRate, i18n.language) })} value={invoice.vat_amount} />
            <TotalRow label={t('invoiceDetail.totals.servicesTtc')} value={invoice.prestations_ttc} />
          </>
        )}
        <TotalRow label={t('invoiceDetail.totals.outlays')} value={invoice.debours} />
        {invoice.cautions > 0 && <TotalRow label={t('invoiceDetail.totals.cautions')} value={invoice.cautions} />}
        <TotalRow label={t('invoiceDetail.totals.gross')} value={invoice.gross_total} emphasis="strong" />
        {invoice.provisions > 0 && <TotalRow label={t('invoiceDetail.totals.provisions')} value={-invoice.provisions} />}
        <TotalRow label={refund ? t('invoiceDetail.totals.refund') : t('invoiceDetail.totals.net')} value={Math.abs(invoice.net_to_pay)} emphasis="final" />
      </dl>
      <p className="mt-3 text-xs text-slate-500">{t('invoiceDetail.frozenNote')}</p>
    </section>
  );
}

/**
 * Règlement du dossier (toutes ses factures) : la facture dans son contexte, calculé à la lecture.
 * Le paiement se suit par dossier, jamais par facture (pas de rapprochement facture par facture).
 */
function SettlementCard({ file }) {
  const { t } = useTranslation('billing');
  const fromHere = useFromHere();
  const payment = file.payment;
  const refund = payment?.status === 'a_rembourser';
  const link = `inline-flex min-h-6 items-center rounded font-mono text-slate-900 underline-offset-2 hover:underline ${FOCUS_RING}`;
  return (
    <section aria-labelledby="reglement-dossier" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="reglement-dossier" className="text-base font-semibold text-slate-900">{t('invoiceDetail.settlement.title')}</h2>
        {payment?.status && <PaymentBadge status={payment.status} />}
      </div>
      <p className="mt-1 text-sm text-slate-600">{t('invoiceDetail.settlement.scope', { number: file.number })}</p>
      {payment?.status ? (
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-slate-600">{t('invoiceDetail.settlement.invoiced')}</dt>
            <dd><Amount value={payment.invoiced} /></dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-slate-600">{t('invoiceDetail.settlement.received')}</dt>
            <dd><Amount value={payment.paid} /></dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 border-t border-slate-200 pt-2">
            <dt className="font-semibold text-slate-900">{t(refund ? 'invoiceDetail.settlement.refundDue' : 'invoiceDetail.settlement.balance')}</dt>
            <dd><Amount value={refund ? payment.to_refund : payment.balance} strong /></dd>
          </div>
        </dl>
      ) : (
        <p className="mt-4 text-sm text-slate-600">{t('invoiceDetail.settlement.nothing')}</p>
      )}
      <dl className="mt-4 flex justify-between gap-3 border-t border-slate-100 pt-3 text-sm">
        <dt className="text-slate-500">{t('invoiceDetail.settlement.booking')}</dt>
        <dd>
          {file.booking ? (
            <Link to={`/bookings/${file.booking.id}`} state={fromHere} className={link}>
              {file.booking.booking_number}
            </Link>
          ) : (
            <span className="text-slate-500">{t('invoiceDetail.settlement.noBooking')}</span>
          )}
        </dd>
      </dl>
      <Link to={`${FILES_PATH}/${file.id}`} state={fromHere} className={`${SECONDARY_BUTTON} mt-4 w-full`}>
        <BanknoteIcon className="h-4 w-4" />
        {t('invoiceDetail.settlement.open')}
      </Link>
    </section>
  );
}

function ClientCard({ client }) {
  const { t } = useTranslation('billing');
  const fromHere = useFromHere();
  const rows = [
    ['clientCode', client.code, true],
    ['niu', client.niu, true],
    ['rccm', client.rccm, true],
    ['cni', client.cni_number, true],
  ].filter(([, value]) => value);
  return (
    <section aria-labelledby="client-facture" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <h2 id="client-facture" className="text-base font-semibold text-slate-900">{t('invoiceDetail.client')}</h2>
      <Link
        to={`/clients/${client.id}`}
        state={fromHere}
        className={`mt-3 inline-flex min-h-6 items-center rounded font-medium text-slate-900 underline-offset-2 hover:underline ${FOCUS_RING}`}
      >
        {client.name}
      </Link>
      <dl className="mt-2 space-y-1.5 text-sm">
        {rows.map(([key, value, mono]) => (
          <div key={key} className="flex justify-between gap-3">
            <dt className="shrink-0 text-slate-500">{t(`invoiceDetail.${key}`)}</dt>
            <dd className={`wrap-break-word text-right text-slate-800 ${mono ? 'font-mono text-xs' : ''}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Fiche d'une facture : en-tête, PDF, lignes figées, montants, client ; annulation motivée par l'admin. */
export default function InvoiceDetail() {
  const { t } = useTranslation('billing');
  const { id } = useParams();
  const validId = readId(id);
  const { can } = useAuth();
  const { showToast } = useToast();
  const origin = useOrigin(INVOICES_PATH);
  const fromHere = useFromHere();
  const { data: invoice, isLoading, isError, error, refetch } = useInvoice(validId);
  const cancelInvoice = useCancelInvoice();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const fetchPdf = useCallback(() => fetchInvoicePdf(validId), [validId]);
  const pdf = usePdfActions(fetchPdf, invoiceFileName(invoice?.number ?? ''));

  const backLink = (
    <Link to={origin.to} state={origin.state} className={SECONDARY_BUTTON}>
      <ArrowLeftIcon className="h-4 w-4" />
      {t('invoiceDetail.backToList')}
    </Link>
  );

  if (!validId || (isError && error?.status === 404)) {
    return <NotFound title={t('invoiceDetail.notFound')} message={t('invoiceDetail.notFoundText')} backLink={backLink} />;
  }
  if (isError) {
    return (
      <div className="mx-auto max-w-7xl">
        <ListError message={error?.message} onRetry={() => refetch()} />
      </div>
    );
  }
  if (isLoading || !invoice) {
    return (
      <div className="mx-auto max-w-7xl" role="status" aria-busy="true" aria-label={t('invoiceDetail.loading')}>
        <span className="sr-only">{t('invoiceDetail.loading')}…</span>
        <div className="h-4 w-40 motion-safe:animate-pulse rounded bg-slate-200" aria-hidden="true" />
        <div className="mt-4 h-9 w-64 motion-safe:animate-pulse rounded bg-slate-200" aria-hidden="true" />
        <div className="mt-6 grid gap-4 lg:grid-cols-3" aria-hidden="true">
          <div className="h-64 motion-safe:animate-pulse rounded-xl bg-slate-100 lg:col-span-2" />
          <div className="h-64 motion-safe:animate-pulse rounded-xl bg-slate-100" />
        </div>
      </div>
    );
  }

  const snapshot = invoice.snapshot ?? {};
  const cancelled = invoice.status === 'annulee';
  const canCancel = !cancelled && can('invoices:cancel');
  const services = invoice.lines.filter((line) => line.nature === 'prestation');
  const outlays = invoice.lines.filter((line) => line.nature === 'debours');
  const cautions = invoice.lines.filter((line) => line.nature === 'caution');

  function confirmCancel(reason) {
    setCancelError(null);
    cancelInvoice.mutate(
      { id: invoice.id, reason },
      {
        onSuccess: () => {
          setCancelOpen(false);
          showToast(t('invoiceDetail.cancelled', { number: invoice.number }));
        },
        onError: (err) => setCancelError(err.message),
      }
    );
  }

  return (
    <div className="mx-auto max-w-7xl">
      <Breadcrumbs items={[{ label: t('invoices.title'), to: origin.listHref }, { label: invoice.number }]} />

      <header className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-2xl font-semibold tracking-wide text-slate-900">{invoice.number}</h1>
            <InvoiceStatusBadge status={invoice.status} />
            {invoice.is_specimen && <SpecimenBadge />}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            <span className="font-medium text-slate-800">{t(`invoiceKinds.${invoice.kind}`)}</span>
            {' · '}
            {t('invoiceDetail.issuedOn', { date: formatDate(invoice.issued_on) })}
            {invoice.issued_by_name && <> {t('invoiceDetail.issuedBy', { name: invoice.issued_by_name })}</>}
            {' · '}
            <Link
              to={`${FILES_PATH}/${invoice.file.id}`}
              state={fromHere}
              className={`inline-flex min-h-6 items-center rounded font-mono font-medium text-slate-900 underline-offset-2 hover:underline ${FOCUS_RING}`}
            >
              {t('invoiceDetail.file', { number: invoice.file.number })}
            </Link>
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
          <Link to={origin.to} state={origin.state} className={SECONDARY_BUTTON}>
            <ArrowLeftIcon className="h-4 w-4" />
            {origin.label}
          </Link>
          {canCancel && (
            <button
              type="button"
              onClick={() => {
                setCancelError(null);
                setCancelOpen(true);
              }}
              className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-red-700 ring-1 ring-red-300 transition hover:bg-red-50 ${FOCUS_RING}`}
            >
              <XIcon className="h-4 w-4" />
              {t('invoiceDetail.cancel')}
            </button>
          )}
          <button type="button" onClick={pdf.print} disabled={Boolean(pdf.pending)} aria-label={t('invoiceDetail.printAria', { number: invoice.number })} className={SECONDARY_BUTTON}>
            <PrinterIcon className="h-4 w-4" />
            {pdf.pending === 'print' ? t('invoiceDetail.printing') : t('invoiceDetail.print')}
          </button>
          <button type="button" onClick={pdf.download} disabled={Boolean(pdf.pending)} aria-label={t('invoiceDetail.downloadAria', { number: invoice.number })} className={PRIMARY_BUTTON}>
            <DownloadIcon className="h-4 w-4" />
            {pdf.pending === 'download' ? t('invoiceDetail.downloading') : t('invoiceDetail.download')}
          </button>
        </div>
      </header>

      {pdf.error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {pdf.error}
        </p>
      )}

      <div className="mt-4 space-y-3">
        {invoice.is_specimen && (
          <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">{t('invoiceDetail.specimenBanner')}</p>
              <p className="mt-0.5">{t('invoiceDetail.specimenText', { date: formatDate(snapshot.start_date) })}</p>
            </div>
          </div>
        )}
        {snapshot.issuer?.is_example && (
          <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {t('invoiceDetail.exampleIdentity')}
          </p>
        )}
        {cancelled && (
          <div role="status" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
            <p className="font-semibold">
              {t('invoiceDetail.cancelledBanner', { date: formatDateTime(invoice.cancelled_at) })}
              {invoice.cancelled_by_name && <> {t('invoiceDetail.cancelledBy', { name: invoice.cancelled_by_name })}</>}
            </p>
            <p className="mt-0.5 wrap-break-word">{invoice.cancel_reason}</p>
          </div>
        )}
      </div>

      <div className="mt-6 grid items-start gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <LineSection id="facture-prestations" title={t('invoiceDetail.services')} lines={services} />
          <LineSection id="facture-debours" title={t('invoiceDetail.outlays')} lines={outlays} outlays />
          <LineSection id="facture-cautions" title={t('invoiceDetail.cautions')} lines={cautions} outlays />
        </div>
        <div className="flex flex-col gap-4">
          <Totals invoice={invoice} />
          <SettlementCard file={invoice.file} />
          {snapshot.client && <ClientCard client={snapshot.client} />}
        </div>
      </div>

      <ReasonDialog
        open={cancelOpen}
        title={t('invoiceDetail.cancelTitle', { number: invoice.number })}
        description={t('invoiceDetail.cancelText')}
        label={t('invoiceDetail.cancelReason')}
        confirmLabel={t('invoiceDetail.cancel')}
        minLength={CANCEL_REASON_MIN}
        loading={cancelInvoice.isPending}
        error={cancelError}
        onConfirm={confirmCancel}
        onCancel={() => setCancelOpen(false)}
      />
    </div>
  );
}
