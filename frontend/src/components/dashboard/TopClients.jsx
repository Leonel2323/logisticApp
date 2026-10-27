import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useFromHere } from '../../hooks/useReturnTo';
import { formatNumber } from '../../i18n/format';
import { Delta } from './KpiTile';
import Panel, { LINK, PanelUnavailable, SkeletonRows } from './Panel';

const COLUMNS = ['entrees', 'sorties', 'sur_parc', 'bookings_actifs'];

function LateBadge({ count }) {
  const { t } = useTranslation('dashboard');
  if (count === 0) return <span className="text-slate-400 tabular-nums">0</span>;
  return (
    <span className="inline-flex items-center rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800 ring-1 ring-red-600/20 ring-inset tabular-nums">
      {t('clients.late', { count })}
    </span>
  );
}

/**
 * Clients : actifs sur la période (comparés à la précédente) et les plus actifs, avec leur
 * situation du moment (parc, bookings non clôturés, retards) pour repérer ceux à suivre.
 * @param {{ clients: object|null|undefined, days: number, loading: boolean, error?: Error|null, onRetry: () => void, retrying: boolean }} props
 */
export default function TopClients({ clients, days, loading, error, onRetry, retrying }) {
  const { t } = useTranslation('dashboard');
  const linkState = useFromHere();

  let content;
  if (loading) content = <SkeletonRows rows={5} />;
  else if (error || !clients) content = <PanelUnavailable message={error?.message} onRetry={onRetry} retrying={retrying} />;
  else
    content = (
      <>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
          <p>
            <span className="text-2xl font-semibold text-slate-900 tabular-nums">{formatNumber(clients.actifs.current)}</span>{' '}
            <span className="text-sm text-slate-600">{t('clients.activeOf', { total: formatNumber(clients.total) })}</span>
          </p>
          <Delta pair={clients.actifs} goodWhen="up" days={days} />
        </div>

        {clients.top.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">{t('clients.empty')}</p>
        ) : (
          <>
            {/* Grand écran : tableau. */}
            <table className="mt-4 hidden w-full text-sm md:table">
              <caption className="sr-only">{t('clients.tableCaption')}</caption>
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th scope="col" className="py-2 pr-3 text-left font-medium">
                    {t('clients.columns.name')}
                  </th>
                  {COLUMNS.map((column) => (
                    <th key={column} scope="col" className="px-2 py-2 text-right font-medium">
                      {t(`clients.columns.${column}`)}
                    </th>
                  ))}
                  <th scope="col" className="py-2 pl-2 text-right font-medium">
                    {t('clients.columns.bookings_retard')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {clients.top.map((client) => (
                  <tr key={client.id}>
                    <th scope="row" className="py-2 pr-3 text-left font-normal">
                      <Link to={`/clients/${client.id}`} state={linkState} className={LINK}>
                        {client.name}
                      </Link>
                      <span className="block text-xs text-slate-500">{t(`clients.types.${client.type}`, { defaultValue: client.type })}</span>
                    </th>
                    {COLUMNS.map((column) => (
                      <td key={column} className="px-2 py-2 text-right text-slate-800 tabular-nums">
                        {formatNumber(client[column])}
                      </td>
                    ))}
                    <td className="py-2 pl-2 text-right">
                      <LateBadge count={client.bookings_retard} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Mobile : cartes. */}
            <ul className="mt-4 space-y-2 md:hidden">
              {clients.top.map((client) => (
                <li key={client.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <Link to={`/clients/${client.id}`} state={linkState} className={`${LINK} min-w-0 break-words`}>
                      {client.name}
                    </Link>
                    <LateBadge count={client.bookings_retard} />
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                    {COLUMNS.map((column) => (
                      <div key={column} className="flex justify-between gap-2">
                        <dt className="text-slate-500">{t(`clients.columns.${column}`)}</dt>
                        <dd className="font-semibold text-slate-900 tabular-nums">{formatNumber(client[column])}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
          </>
        )}
      </>
    );

  return (
    <Panel title={t('clients.title')} description={t('clients.description')}>
      {content}
    </Panel>
  );
}
