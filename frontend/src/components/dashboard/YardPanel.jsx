import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useFromHere } from '../../hooks/useReturnTo';
import { formatNumber } from '../../i18n/format';
import { InfoIcon } from '../icons';
import Panel, { LINK, PanelUnavailable, SkeletonRows } from './Panel';

const TYPES = ['40HC', '40FT', '20FT', '10FT'];
const STATES = ['PLEIN', 'VIDE'];
const days = (value) => formatNumber(value, { maximumFractionDigits: 1 });

/**
 * Parc : conteneurs présents (dernier mouvement = arrivée) par type et état, ancienneté, les plus
 * anciens, et le séjour des conteneurs sortis pendant la période.
 * @param {{ containers: object|null|undefined, dwell: object|null|undefined, loading: boolean,
 *   error?: Error|null, onRetry: () => void, retrying: boolean }} props
 */
export default function YardPanel({ containers, dwell, loading, error, onRetry, retrying }) {
  const { t } = useTranslation('dashboard');
  const linkState = useFromHere();

  let content;
  if (loading) content = <SkeletonRows rows={6} />;
  else if (error || !containers) content = <PanelUnavailable message={error?.message} onRetry={onRetry} retrying={retrying} />;
  else {
    const yard = containers.sur_parc;
    const rows = TYPES.map((type) => ({ type, ...yard.par_type[type], total: STATES.reduce((sum, state) => sum + (yard.par_type[type]?.[state] ?? 0), 0) })).filter(
      (row) => row.total > 0
    );
    const biggest = Math.max(1, ...rows.map((row) => row.total));

    content = (
      <>
        <dl className="grid grid-cols-3 gap-3">
          <div className="min-w-0">
            <dt className="text-xs font-medium text-slate-600">{t('yard.onYard')}</dt>
            <dd className="text-2xl font-semibold text-slate-900 tabular-nums">{formatNumber(yard.total)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-slate-600">{t('yard.averageStay')}</dt>
            <dd className="text-2xl font-semibold text-slate-900 tabular-nums">
              {yard.sejour_moyen_jours === null ? '—' : t('yard.days', { value: days(yard.sejour_moyen_jours) })}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-medium text-slate-600">{t('yard.longestStay')}</dt>
            <dd className="text-2xl font-semibold text-slate-900 tabular-nums">
              {yard.sejour_max_jours === null ? '—' : t('yard.days', { value: days(yard.sejour_max_jours) })}
            </dd>
          </div>
        </dl>

        {rows.length > 0 ? (
          <table className="mt-4 w-full text-sm">
            <caption className="sr-only">{t('yard.tableCaption')}</caption>
            <thead className="text-xs text-slate-500">
              <tr>
                <th scope="col" className="pb-1 text-left font-medium">
                  {t('yard.type')}
                </th>
                <th scope="col" className="w-2/5 pb-1 font-medium">
                  <span className="sr-only">{t('yard.share')}</span>
                </th>
                {STATES.map((state) => (
                  <th key={state} scope="col" className="pb-1 text-right font-medium">
                    {t(`yard.states.${state}`)}
                  </th>
                ))}
                <th scope="col" className="pb-1 text-right font-medium">
                  {t('yard.total')}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.type}>
                  <th scope="row" className="py-1.5 pr-2 text-left font-mono font-medium text-slate-900">
                    {row.type}
                  </th>
                  <td className="py-1.5 pr-3">
                    <span className="block h-2 rounded-r-full bg-[#2a78d6]" style={{ width: `${(row.total / biggest) * 100}%` }} aria-hidden="true" />
                  </td>
                  {STATES.map((state) => (
                    <td key={state} className="py-1.5 pl-2 text-right text-slate-700 tabular-nums">
                      {formatNumber(row[state] ?? 0)}
                    </td>
                  ))}
                  <td className="py-1.5 pl-2 text-right font-semibold text-slate-900 tabular-nums">{formatNumber(row.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-4 text-sm text-slate-500">{t('yard.empty')}</p>
        )}

        {containers.plus_anciens.length > 0 && (
          <div className="mt-5">
            <h3 className="text-sm font-semibold text-slate-900">{t('yard.oldest')}</h3>
            <ol className="mt-2 divide-y divide-slate-100">
              {containers.plus_anciens.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <Link to={`/containers/${item.id}`} state={linkState} className={`${LINK} font-mono text-sm break-all`}>
                      {item.container_number}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {[`${item.type} · ${t(`yard.states.${item.state}`)}`, item.client_name ?? t('alerts.noClient')].join(' · ')}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-slate-900 tabular-nums">{t('yard.days', { value: formatNumber(item.days_on_yard) })}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {dwell && (
          <div className="mt-5 rounded-lg bg-slate-50 p-3 text-sm">
            <p className="font-medium text-slate-900">{t('yard.exitStay')}</p>
            {dwell.count === 0 ? (
              <p className="mt-1 text-slate-600">{t('yard.noExit')}</p>
            ) : (
              <p className="mt-1 text-slate-700">
                {t('yard.exitStayValues', { average: days(dwell.moyenne_jours), median: days(dwell.mediane_jours), count: dwell.count })}
              </p>
            )}
            {dwell.reconstitues > 0 && (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-600">
                <InfoIcon className="mt-px h-3.5 w-3.5" />
                {t('yard.reconstructed', { count: dwell.reconstitues, total: dwell.count })}
              </p>
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <Panel
      title={t('yard.title')}
      description={t('yard.description')}
      action={
        <Link to="/containers?movement=IN" className={`${LINK} inline-flex min-h-11 items-center text-sm`}>
          {t('yard.openList')}
        </Link>
      }
    >
      {content}
    </Panel>
  );
}
