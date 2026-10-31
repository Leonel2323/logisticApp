import { useTranslation } from 'react-i18next';
import { formatNumber } from '../../i18n/format';
import GroupedBarChart from './GroupedBarChart';

export { bucketLabel, niceScale } from './GroupedBarChart';

// Deux séries, couleurs catégorielles validées (dataviz : contraste ≥ 3:1 sur blanc, ΔE daltonisme
// 24,7) : entrées = bleu, sorties = orange. Le texte reste à l'encre du texte, jamais à la couleur.
export const SERIES = [
  { key: 'entrees', type: 'IN', bar: 'bg-[#2a78d6]' },
  { key: 'sorties', type: 'OUT', bar: 'bg-[#eb6834]' },
];

const compact = (value) => formatNumber(value, { notation: 'compact' });

/**
 * Entrées et sorties par pas (jour, semaine ou mois) sur la période.
 * @param {{ series: { unit: 'day'|'week'|'month', buckets: { key: string, start: string, end: string }[],
 *   entrees: number[], sorties: number[] } }} props
 */
export default function MovementsChart({ series }) {
  const { t } = useTranslation('dashboard');
  const total = (key) => series[key].reduce((sum, value) => sum + value, 0);
  return (
    <GroupedBarChart
      buckets={series.buckets}
      unit={series.unit}
      series={SERIES.map(({ key, bar }) => ({ key, bar, label: t(`chart.series.${key}`), values: series[key] }))}
      format={formatNumber}
      axisFormat={compact}
      text={{
        label: t('chart.label'),
        summary: t('chart.summary', { entrees: total('entrees'), sorties: total('sorties'), unit: t(`chart.units.${series.unit}`) }),
        tableCaption: t('chart.tableCaption'),
        empty: t('chart.empty'),
      }}
    />
  );
}
