import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import PublicShell, { PublicMessage } from '../components/exits/PublicShell';
import { PRIMARY, SECONDARY } from '../components/exits/styles';
import { AlertIcon, CheckCircleIcon, DownloadIcon, PrinterIcon } from '../components/icons';
import { fetchSharedPdf, getSharedDocument } from '../services/exitDocumentService';
import { usePdfActions } from '../hooks/usePdfActions';
import { setLanguage } from '../i18n';
import { formatDateTime } from '../utils/date';
import { exitDocumentFileName } from '../utils/pdfFiles';

const SECTION_ORDER = ['container', 'booking', 'destination', 'reason', 'transport', 'exit'];

/**
 * Bon de sortie ouvert par un lien de partage (chauffeur, transporteur) : sans compte. Montre ce que le PDF
 * montre, son statut (un bon annulé est signalé en grand), et permet de le télécharger ou de l'imprimer.
 * Un lien invalide, expiré ou révoqué donne toujours le même message : rien ne dit pourquoi.
 */
export default function SharedExitDocument() {
  const { token } = useParams();
  const { t, i18n } = useTranslation('exits');
  const language = i18n.resolvedLanguage ?? i18n.language;
  // La première lecture se fait dans la langue choisie à la création du lien (le serveur la connaît) ; la page
  // l'adopte, puis suit la personne : un autre choix de langue relit le bon dans cette langue.
  const [documentLanguage, setDocumentLanguage] = useState(null);
  const adopted = useRef(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['shared-exit-document', token, documentLanguage],
    queryFn: () => getSharedDocument(token, documentLanguage ? { lang: documentLanguage } : {}),
    // Le bon reste affiché pendant qu'il est relu dans une autre langue.
    placeholderData: keepPreviousData,
    retry: (count, err) => err?.status !== 404 && err?.status !== 400 && err?.status !== 429 && count < 2,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (!data) return;
    if (!adopted.current) {
      adopted.current = true;
      if (data.language && data.language !== language) setLanguage(data.language);
      return;
    }
    if (language !== data.language) setDocumentLanguage(language);
  }, [data, language]);

  const fetchPdf = useCallback(() => fetchSharedPdf(token, { lang: language }), [token, language]);
  const pdf = usePdfActions(fetchPdf, exitDocumentFileName(data?.document_number ?? 'bon'));

  if (isLoading) {
    return (
      <PublicShell>
        <div role="status" aria-busy="true" className="space-y-4">
          <span className="sr-only">{t('public.loading')}</span>
          <div className="h-24 rounded-2xl bg-slate-200 motion-safe:animate-pulse" aria-hidden="true" />
          <div className="h-64 rounded-2xl bg-slate-200 motion-safe:animate-pulse" aria-hidden="true" />
        </div>
      </PublicShell>
    );
  }

  if (isError) {
    const gone = error?.status === 404 || error?.status === 400;
    return (
      <PublicShell>
        <PublicMessage
          tone={gone ? 'neutral' : 'danger'}
          title={gone ? t('public.goneTitle') : t('public.networkTitle')}
          text={gone ? t('public.goneText') : error?.status === 429 ? error.message : t('public.networkText')}
          action={
            gone ? undefined : (
              <button type="button" onClick={() => refetch()} className={SECONDARY}>
                {t('public.retry')}
              </button>
            )
          }
        />
      </PublicShell>
    );
  }

  const cancelled = data.status === 'cancelled';
  const sections = data.sections ?? {};

  return (
    <PublicShell>
      <article aria-labelledby="shared-title" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <header className={`px-5 py-5 sm:px-6 ${cancelled ? 'bg-red-50' : 'bg-white'}`}>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{t('public.title')}</p>
          <h1 id="shared-title" className="mt-1 font-mono text-2xl font-semibold tracking-tight text-slate-900">
            {data.document_number}
          </h1>
          <p
            className={`mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-inset ${
              cancelled ? 'bg-red-100 text-red-800 ring-red-600/20' : 'bg-emerald-50 text-emerald-800 ring-emerald-600/20'
            }`}
          >
            {cancelled ? <AlertIcon className="h-4 w-4" /> : <CheckCircleIcon className="h-4 w-4" />}
            {cancelled ? t('public.cancelled') : t('public.valid')}
          </p>
          {cancelled && (
            <div role="alert" className="mt-3 rounded-lg bg-red-100/70 px-3 py-2 text-sm text-red-900">
              <p>{t('public.cancelledText')}</p>
              {data.cancel_reason && <p className="mt-1 break-words font-medium">{data.cancel_reason}</p>}
            </div>
          )}
          <p className="mt-3 text-xs text-slate-500">
            {t('public.issued', { date: formatDateTime(data.issued_at) })}
            {data.expires_at && <> · {t('public.linkExpires', { date: formatDateTime(data.expires_at) })}</>}
          </p>
        </header>

        <div className="grid gap-px border-t border-slate-100 bg-slate-100 sm:grid-cols-2">
          {SECTION_ORDER.filter((key) => (sections[key] ?? []).length > 0).map((key) => (
            <section key={key} aria-labelledby={`shared-${key}`} className="bg-white px-5 py-4 sm:px-6">
              <h2 id={`shared-${key}`} className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t(`public.sections.${key}`)}
              </h2>
              <dl className="mt-2 space-y-2">
                {sections[key].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-slate-500">{label}</dt>
                    <dd className="break-words text-sm font-medium text-slate-900">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
          {sections.notes && (
            <section aria-labelledby="shared-notes" className="bg-white px-5 py-4 sm:col-span-2 sm:px-6">
              <h2 id="shared-notes" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t('public.notes')}
              </h2>
              <p className="mt-2 break-words text-sm text-slate-900">{sections.notes}</p>
            </section>
          )}
        </div>

        <div className="border-t border-slate-100 px-5 py-4 sm:px-6">
          <div className="grid gap-2 sm:flex">
            <button type="button" onClick={pdf.download} disabled={Boolean(pdf.pending)} className={PRIMARY}>
              <DownloadIcon className="h-4 w-4" />
              {pdf.pending === 'download' ? t('public.working') : t('public.download')}
            </button>
            <button type="button" onClick={pdf.print} disabled={Boolean(pdf.pending)} className={SECONDARY}>
              <PrinterIcon className="h-4 w-4" />
              {pdf.pending === 'print' ? t('public.working') : t('public.print')}
            </button>
          </div>
          {pdf.error && (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {pdf.error || t('public.pdfError')}
            </p>
          )}
        </div>
      </article>
    </PublicShell>
  );
}
