import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { currentLocale, formatNumber } from '../../i18n/format';
import { FOCUS_RING } from './Panel';

// Deux séries, couleurs catégorielles validées (dataviz : contraste ≥ 3:1 sur blanc, ΔE daltonisme
// 24,7) : entrées = bleu, sorties = orange. Le texte reste à l'encre du texte, jamais à la couleur.
export const SERIES = [
  { key: 'entrees', type: 'IN', bar: 'bg-[#2a78d6]' },
  { key: 'sorties', type: 'OUT', bar: 'bg-[#eb6834]' },
];

const utc = (day) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date, 12));
};

/** Libellé court d'un pas : « 25 sept. », « sem. du 21 sept. », « oct. 2026 ». */
export function bucketLabel(bucket, unit, t) {
  const format = (options) => new Intl.DateTimeFormat(currentLocale(), { ...options, timeZone: 'UTC' }).format(utc(bucket.start));
  if (unit === 'month') return format({ month: 'short', year: 'numeric' });
  const day = format({ day: 'numeric', month: 'short' });
  return unit === 'week' ? t('chart.weekOf', { day }) : day;
}

/** Période complète d'un pas, pour l'infobulle : « 21 sept. – 27 sept. 2026 ». */
function bucketRange(bucket) {
  const format = new Intl.DateTimeFormat(currentLocale(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return bucket.start === bucket.end ? format.format(utc(bucket.start)) : format.formatRange(utc(bucket.start), utc(bucket.end));
}

/** Graduation « propre » (1, 2, 5 × 10ⁿ) au-dessus du maximum, en 4 pas. */
export function niceScale(max) {
  if (max <= 0) return { top: 4, step: 1 };
  const rough = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((factor) => factor * magnitude).find((value) => value >= rough);
  return { top: step * Math.ceil(max / step), step };
}

/**
 * Entrées et sorties par pas (jour, semaine ou mois) sur la période. Colonnes groupées sur une
 * seule échelle ; survol ou flèches du clavier : détail du pas ; tableau des valeurs à la demande.
 * @param {{ series: { unit: 'day'|'week'|'month', buckets: { key: string, start: string, end: string }[],
 *   entrees: number[], sorties: number[] } }} props
 */
export default function MovementsChart({ series }) {
  const { t } = useTranslation('dashboard');
  const [active, setActive] = useState(null);
  const [showTable, setShowTable] = useState(false);
  const summaryId = useId();
  const tableId = useId();

  const { buckets, unit } = series;
  const count = buckets.length;
  const max = Math.max(0, ...series.entrees, ...series.sorties);
  const { top, step } = niceScale(max);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, index) => index * step);
  const totals = Object.fromEntries(SERIES.map(({ key }) => [key, series[key].reduce((sum, value) => sum + value, 0)]));
  // Cinq libellés au plus sous l'axe : premier, dernier et des intermédiaires réguliers.
  const labelEvery = Math.max(1, Math.ceil(count / 5));
  const labelled = (index) => index === 0 || index === count - 1 || (index % labelEvery === 0 && count - 1 - index >= labelEvery / 2);

  const onKeyDown = (event) => {
    const moves = { ArrowRight: 1, ArrowLeft: -1 };
    if (event.key in moves) {
      event.preventDefault();
      setActive((current) => Math.min(count - 1, Math.max(0, (current ?? (moves[event.key] > 0 ? -1 : count)) + moves[event.key])));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActive(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActive(count - 1);
    } else if (event.key === 'Escape') {
      setActive(null);
    }
  };

  const current = active === null ? null : buckets[active];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-700" aria-label={t('chart.legend')}>
          {SERIES.map(({ key, bar }) => (
            <li key={key} className="flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-sm ${bar}`} aria-hidden="true" />
              <span>{t(`chart.series.${key}`)}</span>
              <span className="font-semibold text-slate-900 tabular-nums">{formatNumber(totals[key])}</span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          aria-expanded={showTable}
          aria-controls={tableId}
          onClick={() => setShowTable((value) => !value)}
          className={`min-h-11 rounded-lg px-2 text-sm font-medium text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}
        >
          {showTable ? t('chart.hideTable') : t('chart.showTable')}
        </button>
      </div>

      <p id={summaryId} className="sr-only">
        {t('chart.summary', { entrees: totals.entrees, sorties: totals.sorties, unit: t(`chart.units.${unit}`) })}
      </p>

      {max === 0 ? (
        <p className="flex h-48 items-center justify-center rounded-lg bg-slate-50 text-sm text-slate-500">{t('chart.empty')}</p>
      ) : (
        <div className="flex min-w-0 gap-2">
          {/* Axe des valeurs : graduations propres, du haut vers le bas. */}
          <div className="relative h-48 w-8 shrink-0 text-right text-xs text-slate-500 tabular-nums sm:h-56" aria-hidden="true">
            {ticks.map((tick) => (
              <span key={tick} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(tick / top) * 100}%` }}>
                {formatNumber(tick, { notation: 'compact' })}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div
              role="group"
              tabIndex={0}
              aria-label={t('chart.label')}
              aria-describedby={summaryId}
              onKeyDown={onKeyDown}
              onMouseLeave={() => setActive(null)}
              onBlur={() => setActive(null)}
              className={`relative h-48 rounded-md sm:h-56 ${FOCUS_RING}`}
            >
              {ticks.map((tick) => (
                <span key={tick} className="absolute inset-x-0 h-px bg-slate-100" style={{ bottom: `${(tick / top) * 100}%` }} aria-hidden="true" />
              ))}
              <div className="absolute inset-0 flex items-end" aria-hidden="true">
                {buckets.map((bucket, index) => (
                  <div
                    key={bucket.key}
                    onMouseEnter={() => setActive(index)}
                    className={`flex h-full min-w-0 flex-1 items-end justify-center gap-px px-px ${active === index ? 'bg-slate-100/80' : ''}`}
                  >
                    {SERIES.map(({ key, bar }) => {
                      const value = series[key][index];
                      return (
                        <span
                          key={key}
                          className={`w-full max-w-3 rounded-t-[3px] ${bar}`}
                          // Une valeur non nulle reste visible (2 px au moins) ; zéro ne dessine rien.
                          style={{ height: value > 0 ? `max(2px, ${(value / top) * 100}%)` : 0 }}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>

              {current && (
                <div
                  role="status"
                  className={`pointer-events-none absolute top-0 z-10 w-max max-w-56 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg ${
                    active < count / 2 ? '' : '-translate-x-full'
                  }`}
                  style={{ left: `${((active + (active < count / 2 ? 0 : 1)) / count) * 100}%` }}
                >
                  <p className="font-semibold text-slate-900">{bucketRange(current)}</p>
                  {SERIES.map(({ key, bar }) => (
                    <p key={key} className="mt-1 flex items-center gap-2 text-slate-700">
                      <span className={`h-2 w-2 rounded-sm ${bar}`} aria-hidden="true" />
                      {t(`chart.series.${key}`)}
                      <span className="ml-auto pl-3 font-semibold text-slate-900 tabular-nums">{formatNumber(series[key][active])}</span>
                    </p>
                  ))}
                </div>
              )}
            </div>
            <div className="relative mt-2 h-4 text-xs text-slate-500" aria-hidden="true">
              {buckets.map((bucket, index) =>
                labelled(index) ? (
                  <span
                    key={bucket.key}
                    className={`absolute whitespace-nowrap ${index === 0 ? '' : index === count - 1 ? '-translate-x-full' : '-translate-x-1/2'}`}
                    style={{ left: `${index === 0 ? 0 : index === count - 1 ? 100 : ((index + 0.5) / count) * 100}%` }}
                  >
                    {bucketLabel(bucket, unit, t)}
                  </span>
                ) : null
              )}
            </div>
          </div>
        </div>
      )}

      <div id={tableId} hidden={!showTable} className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
        {showTable && (
          <table className="w-full text-left text-sm">
            <caption className="sr-only">{t('chart.tableCaption')}</caption>
            <thead className="sticky top-0 bg-slate-50 text-xs text-slate-600">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t(`chart.units.${unit}`)}
                </th>
                {SERIES.map(({ key }) => (
                  <th key={key} scope="col" className="px-3 py-2 text-right font-medium">
                    {t(`chart.series.${key}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {buckets.map((bucket, index) => (
                <tr key={bucket.key}>
                  <th scope="row" className="px-3 py-1.5 font-normal text-slate-700">
                    {bucketRange(bucket)}
                  </th>
                  {SERIES.map(({ key }) => (
                    <td key={key} className="px-3 py-1.5 text-right text-slate-900 tabular-nums">
                      {formatNumber(series[key][index])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
