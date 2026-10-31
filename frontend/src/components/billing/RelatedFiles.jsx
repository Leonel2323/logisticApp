import { useId } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useBillingFiles } from '../../hooks/useBilling';
import { useFromHere, useHereAsReturn } from '../../hooks/useReturnTo';
import { ChevronRightIcon, DocumentIcon, PlusIcon } from '../icons';
import { FileStatusBadge, FOCUS_RING, ListError, PaymentBadge } from './billingUi';
import { FILES_PATH, formatAmount } from '../../utils/billing';
import { formatDate } from '../../utils/date';

const SHOWN = 5;
const COUNT_PARTS = [
  ['ouvert', 'related.opened'],
  ['facture', 'related.invoiced'],
  ['annule', 'related.cancelled'],
];

/** Un chiffre de la section : libellé, montant ; nommé en entier pour les lecteurs d'écran. */
function Figure({ label, value, tone }) {
  const { t } = useTranslation('billing');
  return (
    <div role="group" aria-label={t('related.figureName', { label, value: formatAmount(value) })} className="min-w-0">
      <p className="text-xs font-medium text-slate-600" aria-hidden="true">{label}</p>
      <p className={`mt-0.5 whitespace-nowrap text-lg font-semibold tabular-nums ${value > 0 ? tone : 'text-slate-900'}`} aria-hidden="true">
        {formatAmount(value)}
      </p>
    </div>
  );
}

/**
 * Dossiers de facturation d'un client ou d'un booking, sur sa fiche : les plus récents, leur statut, leur
 * situation de paiement et, pour l'ensemble, ce qui reste à encaisser ou à rembourser (calculé par le serveur).
 * Chaque dossier s'ouvre en gardant le retour ; « Voir les N dossiers » ouvre la liste filtrée.
 * @param {{ filter: { client_id?: number|string, booking_id?: number|string }, emptyText: string,
 *   newLink?: string, showBooking?: boolean }} props
 */
export default function RelatedFiles({ filter, emptyText, newLink, showBooking = true }) {
  const { t } = useTranslation('billing');
  const titleId = useId();
  const fromHere = useFromHere();
  const returnHere = useHereAsReturn();
  const { data, isLoading, isFetching, isError, error, refetch } = useBillingFiles({ ...filter, page: 1, limit: SHOWN });

  const files = data?.billing_files ?? [];
  const total = data?.pagination?.total ?? 0;
  const counts = data?.counts ?? {};
  const balances = data?.balances ?? { to_collect: 0, to_refund: 0 };
  const listHref = `${FILES_PATH}?${new URLSearchParams(Object.entries(filter).map(([key, value]) => [key, String(value)]))}`;
  const summary = [t('files.count', { count: total }), ...COUNT_PARTS.filter(([status]) => counts[status] > 0).map(([status, key]) => t(key, { count: counts[status] }))].join(' · ');

  let content;
  if (isError) {
    content = <ListError message={error?.message} onRetry={() => refetch()} />;
  } else if (isLoading) {
    content = (
      <div role="status" aria-busy="true" aria-label={t('related.loading')} className="space-y-2">
        {[0, 1, 2].map((row) => (
          <div key={row} className="h-14 rounded-lg bg-slate-100 motion-safe:animate-pulse" aria-hidden="true" />
        ))}
      </div>
    );
  } else if (files.length === 0) {
    content = (
      <div className="flex flex-col items-center px-4 py-8 text-center">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
          <DocumentIcon className="h-5 w-5" />
        </span>
        <p className="mt-3 text-sm text-slate-600">{emptyText}</p>
      </div>
    );
  } else {
    content = (
      <div aria-busy={isFetching} className={`motion-safe:transition-opacity ${isFetching ? 'opacity-60' : ''}`}>
        <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 px-4 py-3 ring-1 ring-slate-200">
          <Figure label={t('related.toCollect')} value={balances.to_collect} tone="text-amber-800" />
          <Figure label={t('related.toRefund')} value={balances.to_refund} tone="text-red-700" />
        </div>
        <ul className="mt-3 divide-y divide-slate-100">
          {files.map((file) => (
            <li key={file.id} className="relative flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 flex-1 basis-48">
                <Link
                  to={`${FILES_PATH}/${file.id}`}
                  state={fromHere}
                  aria-label={t('files.openLabel', { number: file.number })}
                  className={`inline-flex min-h-6 items-center rounded font-mono text-sm font-semibold tracking-wide text-slate-900 underline-offset-2 hover:underline ${FOCUS_RING}`}
                >
                  {file.number}
                </Link>
                <p className="text-xs text-slate-600">
                  {t('related.openedOn', { date: formatDate(file.opened_on) })}
                  {showBooking && file.booking_number && <> · {t('related.booking', { number: file.booking_number })}</>}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <span className="whitespace-nowrap text-sm font-medium tabular-nums text-slate-900">{formatAmount(file.actual_total)}</span>
                <div className="flex flex-wrap justify-end gap-1.5">
                  <FileStatusBadge status={file.status} />
                  {file.payment?.status && <PaymentBadge status={file.payment.status} />}
                </div>
              </div>
            </li>
          ))}
        </ul>
        {total > files.length && (
          <Link
            to={listHref}
            className={`mt-1 inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium text-slate-900 hover:underline ${FOCUS_RING}`}
          >
            {t('related.seeAll', { count: total })}
            <ChevronRightIcon className="h-4 w-4" />
          </Link>
        )}
      </div>
    );
  }

  return (
    <section aria-labelledby={titleId} className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-semibold text-slate-900">{t('related.title')}</h2>
          {/* Zone toujours présente : seul son texte change, le nouveau total est donc annoncé. */}
          <p className="min-h-5 text-sm tabular-nums text-slate-500" aria-live="polite">
            {isLoading || isError ? '' : summary}
          </p>
        </div>
        {newLink && (
          <Link
            to={newLink}
            state={{ returnTo: returnHere }}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 sm:min-h-9 ${FOCUS_RING}`}
          >
            <PlusIcon className="h-4 w-4" />
            {t('related.new')}
          </Link>
        )}
      </div>
      <div className="p-3 sm:p-5">{content}</div>
    </section>
  );
}
