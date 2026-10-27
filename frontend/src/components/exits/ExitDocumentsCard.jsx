import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DocumentIcon } from '../icons';
import { useExitDocuments } from '../../hooks/useExitDocuments';
import { formatDateTime } from '../../utils/date';
import ExitDocumentActions from './ExitDocumentActions';
import ShareDialog from './ShareDialog';
import { SECONDARY } from './styles';

/**
 * Bons de sortie d'un conteneur : numéro, statut (valide / annulé), destination et motif, avec télécharger,
 * imprimer et partager. Un bon annulé reste affiché, marqué comme tel, avec qui l'a annulé et pourquoi.
 *
 * @param {Object} props
 * @param {number|string} props.containerId
 * @param {boolean} [props.canShare=false] - peut partager un bon (containers:process)
 */
export default function ExitDocumentsCard({ containerId, canShare = false }) {
  const { t } = useTranslation('exits');
  const { data, isLoading, isError, error, refetch } = useExitDocuments(containerId);
  const [sharing, setSharing] = useState(null);
  const documents = data ?? [];

  return (
    <section aria-labelledby="exit-documents-title" className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 id="exit-documents-title" className="text-base font-semibold text-slate-900">
          {t('docs.title')}
        </h2>
        {!isLoading && !isError && (
          <p className="text-sm tabular-nums text-slate-500" aria-live="polite">
            {t('docs.count', { count: documents.length })}
          </p>
        )}
      </div>

      {isLoading ? (
        <div role="status" aria-busy="true" className="space-y-3 px-5 py-5">
          <span className="sr-only">{t('docs.title')}…</span>
          <div className="h-20 rounded-lg bg-slate-100 motion-safe:animate-pulse" aria-hidden="true" />
        </div>
      ) : isError ? (
        <div className="px-5 py-6 text-center">
          <p role="alert" className="text-sm text-red-700">
            {error?.message || t('docs.loadError')}
          </p>
          <button type="button" onClick={() => refetch()} className={`${SECONDARY} mt-3`}>
            {t('docs.retry')}
          </button>
        </div>
      ) : documents.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-10 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
            <DocumentIcon className="h-5 w-5" />
          </span>
          <p className="mt-3 text-sm font-medium text-slate-700">{t('docs.emptyTitle')}</p>
          <p className="mt-1 max-w-sm text-sm text-slate-500">{t('docs.emptyText')}</p>
        </div>
      ) : (
        <ul aria-label={t('docs.list')} className="divide-y divide-slate-100">
          {documents.map((document) => (
            <ExitDocumentRow key={document.id} document={document} onShare={canShare ? () => setSharing(document) : undefined} />
          ))}
        </ul>
      )}

      <ShareDialog open={Boolean(sharing)} document={sharing} onClose={() => setSharing(null)} />
    </section>
  );
}

function ExitDocumentRow({ document, onShare }) {
  const { t } = useTranslation('exits');
  const cancelled = Boolean(document.cancelled_at);
  const issuer = document.snapshot?.issuer?.name;

  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className={`font-mono text-sm font-semibold ${cancelled ? 'text-slate-500 line-through decoration-slate-400' : 'text-slate-900'}`}>{document.document_number}</p>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
            cancelled ? 'bg-amber-50 text-amber-800 ring-amber-600/20' : 'bg-emerald-50 text-emerald-800 ring-emerald-600/20'
          }`}
        >
          {t(`docs.status.${cancelled ? 'cancelled' : 'valid'}`)}
        </span>
        <span className="text-xs text-slate-500">{document.processed ? t('docs.treated') : t('docs.notTreated')}</span>
      </div>

      <p className="mt-1.5 break-words text-sm text-slate-800">
        <span className="font-medium">{t('docs.to', { place: document.destination_name })}</span>
        <span className="text-slate-500">
          {' · '}
          {t(`destinationTypes.${document.destination_type}`)}
          {' · '}
          {t(`reasons.${document.reason}`)}
          {document.reason === 'export' && document.vessel_name && ` (${document.vessel_name}${document.voyage_number ? ` ${document.voyage_number}` : ''})`}
        </span>
      </p>
      <p className="mt-1 text-xs text-slate-500">
        {t('docs.issued', { date: formatDateTime(document.issued_at) })}
        {issuer && ` · ${t('docs.by', { name: issuer })}`}
      </p>

      {cancelled && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-sm">
          <p className="text-amber-900">{t('docs.cancelledOn', { date: formatDateTime(document.cancelled_at) })}</p>
          {document.cancel_reason && <p className="mt-1 break-words text-slate-700">{t('docs.cancelledReason', { reason: document.cancel_reason })}</p>}
        </div>
      )}

      <div className="mt-3">
        <ExitDocumentActions document={document} onShare={onShare} />
      </div>
    </li>
  );
}
