import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import PublicShell, { PublicMessage } from '../components/exits/PublicShell';
import { SECONDARY } from '../components/exits/styles';
import { AlertIcon, CheckCircleIcon } from '../components/icons';
import { verifyExitDocument } from '../services/exitDocumentService';
import { formatDateTime } from '../utils/date';

/**
 * Vérification d'un bon de sortie à partir du QR imprimé (numéro + code, sans compte) : authentique et
 * valide, authentique mais annulé, ou introuvable (document peut-être falsifié). Ne montre que l'essentiel.
 */
export default function VerifyExitDocument() {
  const { number, code } = useParams();
  const { t } = useTranslation('exits');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['verify-exit-document', number, code],
    queryFn: () => verifyExitDocument(number, code),
    retry: (count, err) => err?.status !== 404 && err?.status !== 400 && err?.status !== 429 && count < 2,
    refetchOnWindowFocus: false,
  });

  if (isLoading) {
    return (
      <PublicShell>
        <div role="status" aria-busy="true">
          <span className="sr-only">{t('verify.loading')}</span>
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
          title={unknown ? t('verify.invalidTitle') : t('verify.networkTitle')}
          text={unknown ? t('verify.invalidText') : error?.status === 429 ? error.message : t('verify.networkText')}
          action={
            unknown ? undefined : (
              <button type="button" onClick={() => refetch()} className={SECONDARY}>
                {t('verify.retry')}
              </button>
            )
          }
        />
      </PublicShell>
    );
  }

  const cancelled = data.status === 'cancelled';
  const rows = [
    [t('verify.number'), <span key="n" className="font-mono">{data.document_number}</span>],
    [t('verify.container'), <span key="c" className="font-mono">{data.container_number ?? '—'}</span>],
    [t('verify.destination'), data.destination_name],
    [t('verify.issued'), formatDateTime(data.issued_at)],
    ...(cancelled ? [[t('verify.cancelledOn'), formatDateTime(data.cancelled_at)]] : []),
  ];

  return (
    <PublicShell>
      <article aria-labelledby="verify-title" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <header className={`flex gap-4 px-5 py-6 sm:px-6 ${cancelled ? 'bg-red-50' : 'bg-emerald-50'}`}>
          <span
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${cancelled ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}
            aria-hidden="true"
          >
            {cancelled ? <AlertIcon className="h-6 w-6" /> : <CheckCircleIcon className="h-6 w-6" />}
          </span>
          <div role={cancelled ? 'alert' : 'status'}>
            <h1 id="verify-title" className="text-lg font-semibold text-slate-900">
              {cancelled ? t('verify.cancelledTitle') : t('verify.validTitle')}
            </h1>
            <p className="mt-1 text-sm text-slate-700">{cancelled ? t('verify.cancelledText') : t('verify.validText')}</p>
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
        <p className="border-t border-slate-100 px-5 py-4 text-xs text-slate-500 sm:px-6">{t('verify.footer')}</p>
      </article>
    </PublicShell>
  );
}
