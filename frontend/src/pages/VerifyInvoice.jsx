import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import PublicShell, { PublicMessage } from '../components/exits/PublicShell';
import { SECONDARY } from '../components/exits/styles';
import { AlertIcon, CheckCircleIcon } from '../components/icons';
import { verifyInvoice } from '../services/billingService';
import { formatAmount } from '../utils/billing';
import { formatDate, formatDateTime } from '../utils/date';

const TONES = {
  valid: { box: 'bg-emerald-50', badge: 'bg-emerald-100 text-emerald-700', Icon: CheckCircleIcon },
  specimen: { box: 'bg-amber-50', badge: 'bg-amber-100 text-amber-800', Icon: AlertIcon },
  cancelled: { box: 'bg-red-50', badge: 'bg-red-100 text-red-700', Icon: AlertIcon },
};

/**
 * Vérification d'une facture à partir du QR imprimé (numéro + code, sans compte) : authentique et valable,
 * spécimen sans valeur, annulée, ou introuvable (document peut-être falsifié). Ne montre que l'essentiel.
 */
export default function VerifyInvoice() {
  const { number, code } = useParams();
  const { t } = useTranslation('billing');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['verify-invoice', number, code],
    queryFn: () => verifyInvoice(number, code),
    retry: (count, err) => err?.status !== 404 && err?.status !== 400 && err?.status !== 429 && count < 2,
    refetchOnWindowFocus: false,
  });

  if (isLoading) {
    return (
      <PublicShell>
        <div role="status" aria-busy="true">
          <span className="sr-only">{t('verifyInvoice.loading')}</span>
          <div className="h-48 rounded-2xl bg-slate-200 motion-safe:animate-pulse" aria-hidden="true" />
        </div>
      </PublicShell>
    );
  }

  if (isError) {
    const unknown = error?.status === 404 || error?.status === 400;
    return (
      <PublicShell>
        <PublicMessage
          tone="danger"
          title={unknown ? t('verifyInvoice.invalidTitle') : t('verifyInvoice.networkTitle')}
          text={unknown ? t('verifyInvoice.invalidText') : error?.status === 429 ? error.message : t('verifyInvoice.networkText')}
          action={
            unknown ? undefined : (
              <button type="button" onClick={() => refetch()} className={SECONDARY}>
                {t('verifyInvoice.retry')}
              </button>
            )
          }
        />
      </PublicShell>
    );
  }

  const state = data.status === 'annulee' ? 'cancelled' : data.is_specimen ? 'specimen' : 'valid';
  const tone = TONES[state];
  const rows = [
    [t('verifyInvoice.number'), <span key="n" className="font-mono">{data.number}</span>],
    [t('verifyInvoice.kind'), t(`invoiceKinds.${data.kind}`)],
    [t('verifyInvoice.client'), data.client_name],
    [t('verifyInvoice.file'), <span key="f" className="font-mono">{data.file_number}</span>],
    [t('verifyInvoice.issued'), formatDate(data.issued_on)],
    [t('verifyInvoice.total'), <span key="t" className="tabular-nums">{formatAmount(data.gross_total)}</span>],
    ...(state === 'cancelled' ? [[t('verifyInvoice.cancelledOn'), formatDateTime(data.cancelled_at)]] : []),
  ];

  return (
    <PublicShell>
      <article aria-labelledby="verify-title" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <header className={`flex gap-4 px-5 py-6 sm:px-6 ${tone.box}`}>
          <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${tone.badge}`} aria-hidden="true">
            <tone.Icon className="h-6 w-6" />
          </span>
          <div role={state === 'valid' ? 'status' : 'alert'}>
            <h1 id="verify-title" className="text-lg font-semibold text-slate-900">
              {t(`verifyInvoice.${state}Title`)}
            </h1>
            <p className="mt-1 text-sm text-slate-700">{t(`verifyInvoice.${state}Text`, { issuer: data.issuer_name })}</p>
          </div>
        </header>
        <dl className="divide-y divide-slate-100 px-5 sm:px-6">
          {rows.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-0.5 py-3 sm:flex-row sm:gap-4">
              <dt className="text-sm text-slate-500 sm:w-40 sm:shrink-0">{label}</dt>
              <dd className="break-words text-sm font-medium text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="border-t border-slate-100 px-5 py-4 text-xs text-slate-500 sm:px-6">{t('verifyInvoice.footer')}</p>
      </article>
    </PublicShell>
  );
}
