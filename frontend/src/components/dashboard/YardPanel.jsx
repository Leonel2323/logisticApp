import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useFromHere } from '../../hooks/useReturnTo';
import { formatNumber } from '../../i18n/format';
import { InfoIcon } from '../icons';
import Panel, { LINK, PanelUnavailable, SkeletonRows } from './Panel';

const TYPES = ['40HC', '40FT', '20FT', '10FT'];
const STATES = ['PLEIN', 'VIDE'];
// Plein : bleu des graphiques ; vide : même teinte éclaircie (les nombres restent dans le tableau).
const STATE_COLORS = { PLEIN: 'bg-[#2a78d6]', VIDE: 'bg-[#a9c9f0]' };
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
    const totals = Object.fromEntries(STATES.map((state) => [state, rows.reduce((sum, row) => sum + (row[state] ?? 0), 0)]));
    const counted = totals.PLEIN + totals.VIDE;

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
          <>
            {/* Légende de la barre empilée, avec la part de pleins : le déséquilibre se lit sans calcul. */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
              <ul className="flex items-center gap-3 text-slate-600">
                {STATES.map((state) => (
                  <li key={state} className="inline-flex items-center gap-1.5">
                    <span className={`h-2.5 w-2.5 rounded-sm ${STATE_COLORS[state]}`} aria-hidden="true" />
                    {t(`yard.states.${state}`)}
                  </li>
                ))}
              </ul>
              <p className="font-medium text-slate-700">{t('yard.fullShare', { percent: formatNumber(totals.PLEIN / counted, { style: 'percent' }) })}</p>
            </div>
            <table className="mt-2 w-full text-sm">
              <caption className="sr-only">{t('yard.tableCaption')}</caption>
              <thead className="border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th scope="col" className="py-2 pr-2 text-left font-medium">
                    {t('yard.type')}
                  </th>
                  <th scope="col" className="w-2/5 py-2 font-medium">
                    <span className="sr-only">{t('yard.share')}</span>
                  </th>
                  {STATES.map((state) => (
                    <th key={state} scope="col" className="py-2 pl-2 text-right font-medium">
                      {t(`yard.states.${state}`)}
                    </th>
                  ))}
                  <th scope="col" className="py-2 pl-2 text-right font-medium">
                    {t('yard.total')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.type}>
                    <th scope="row" className="py-2.5 pr-2 text-left font-mono font-medium text-slate-900">
                      {row.type}
                    </th>
                    <td className="py-2.5 pr-3">
                      {/* Barre empilée plein / vide, longueur relative au type le plus fourni. */}
                      <span className="flex h-2.5 gap-px overflow-hidden rounded-full" style={{ width: `${(row.total / biggest) * 100}%` }} aria-hidden="true">
                        {STATES.map((state) =>
                          row[state] > 0 ? <span key={state} className={`h-full ${STATE_COLORS[state]}`} style={{ width: `${(row[state] / row.total) * 100}%` }} /> : null
                        )}
                      </span>
                    </td>
                    {STATES.map((state) => (
                      <td key={state} className={`py-2.5 pl-2 text-right tabular-nums ${row[state] ? 'text-slate-800' : 'text-slate-500'}`}>
                        {formatNumber(row[state] ?? 0)}
                      </td>
                    ))}
                    <td className="py-2.5 pl-2 text-right font-semibold text-slate-900 tabular-nums">{formatNumber(row.total)}</td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 1 && (
                <tfoot className="border-t border-slate-300">
                  <tr>
                    <th scope="row" colSpan={2} className="py-2.5 pr-2 text-left font-semibold text-slate-900">
                      {t('yard.total')}
                    </th>
                    {STATES.map((state) => (
                      <td key={state} className="py-2.5 pl-2 text-right font-semibold text-slate-900 tabular-nums">
                        {formatNumber(totals[state])}
                      </td>
                    ))}
                    <td className="py-2.5 pl-2 text-right font-semibold text-slate-900 tabular-nums">{formatNumber(counted)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </>
        ) : (
          <p className="mt-4 text-sm text-slate-500">{t('yard.empty')}</p>
        )}

        {containers.plus_anciens.length > 0 && (
          <div className="mt-5">
            <h4 className="text-sm font-semibold text-slate-900">{t('yard.oldest')}</h4>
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
