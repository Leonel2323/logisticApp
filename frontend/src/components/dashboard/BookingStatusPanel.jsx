import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '../../i18n/format';
import { ChevronRightIcon } from '../icons';
import { Delta } from './KpiTile';
import Panel, { FOCUS_RING, PanelUnavailable, SkeletonRows } from './Panel';

// Statuts calculés par le serveur, du plus urgent au plus abouti ; teintes des badges de statut
// de l'application (le libellé est toujours écrit à côté).
const STATUSES = [
  { key: 'retard', bar: 'bg-red-600' },
  { key: 'en_cours', bar: 'bg-blue-600' },
  { key: 'en_attente', bar: 'bg-amber-400' },
  { key: 'cloture', bar: 'bg-emerald-600' },
];

/**
 * Bookings : répartition par statut (instantané), créés et clôturés sur la période.
 * @param {{ bookings: object|null|undefined, days: number, loading: boolean, error?: Error|null, onRetry: () => void, retrying: boolean }} props
 */
export default function BookingStatusPanel({ bookings, days, loading, error, onRetry, retrying }) {
  const { t } = useTranslation('dashboard');

  let content;
  if (loading) content = <SkeletonRows rows={5} />;
  else if (error || !bookings) content = <PanelUnavailable message={error?.message} onRetry={onRetry} retrying={retrying} />;
  else {
    const total = bookings.total;
    const percent = (count) => (total > 0 ? Math.round((count / total) * 100) : 0);
    content = (
      <>
        {total > 0 ? (
          <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
            {STATUSES.map(({ key, bar }) =>
              bookings.par_statut[key] > 0 ? <span key={key} className={`h-full ${bar}`} style={{ width: `${(bookings.par_statut[key] / total) * 100}%` }} /> : null
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-500">{t('bookings.empty')}</p>
        )}

        <ul className="mt-3 divide-y divide-slate-100">
          {STATUSES.map(({ key, bar }) => (
            <li key={key}>
              <Link
                to={`/bookings?status=${key}`}
                className={`-mx-2 flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm hover:bg-slate-50 ${FOCUS_RING}`}
              >
                <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${bar}`} aria-hidden="true" />
                <span className="min-w-0 flex-1 text-slate-700">{t(`bookings.statuses.${key}`)}</span>
                <span className="font-semibold text-slate-900 tabular-nums">{formatNumber(bookings.par_statut[key])}</span>
                <span className="w-10 text-right text-xs text-slate-500 tabular-nums">{formatNumber(percent(bookings.par_statut[key]))} %</span>
                <ChevronRightIcon className="h-4 w-4 text-slate-400" />
              </Link>
            </li>
          ))}
        </ul>

        <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
          {['crees', 'clotures'].map((key) => (
            <div key={key} className="min-w-0">
              <dt className="text-xs font-medium text-slate-600">{t(`bookings.flows.${key}`)}</dt>
              <dd className="mt-0.5">
                <span className="text-xl font-semibold text-slate-900 tabular-nums">{formatNumber(bookings[key].current)}</span>
                <span className="mt-0.5 block">
                  <Delta pair={bookings[key]} goodWhen={key === 'clotures' ? 'up' : null} days={days} />
                </span>
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-pretty text-slate-500">
          {t('bookings.remaining', { count: bookings.conteneurs_restants, late: formatNumber(bookings.conteneurs_en_retard) })}
        </p>
      </>
    );
  }

  return (
    <Panel title={t('bookings.title')} description={t('bookings.description')}>
      {content}
    </Panel>
  );
}
