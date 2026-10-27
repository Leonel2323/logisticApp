import { useTranslation } from 'react-i18next';
import StatCard from './StatCard';
import { ClockIcon, DocumentIcon, DownloadIcon, SpreadsheetIcon } from './icons';
import { EXPIRY_WARNING_DAYS } from '../utils/exports';

/** Vue rapide affichée par les filtres : « all », un format, « expiring » ; null pour un mélange (format + expiration). */
export function viewOf(filters) {
  if (filters.format && filters.expiring) return null;
  if (filters.format) return filters.format;
  return filters.expiring ? 'expiring' : 'all';
}

const CARDS = [
  { view: 'all', Icon: DownloadIcon, tone: 'slate' },
  { view: 'xlsx', Icon: SpreadsheetIcon, tone: 'emerald' },
  { view: 'pdf', Icon: DocumentIcon, tone: 'red' },
  { view: 'expiring', Icon: ClockIcon, tone: 'amber' },
];

/**
 * Cartes de filtrage de « Mes téléchargements » (Tous, Excel, PDF, Expire bientôt), comme sur les autres
 * listes : une carte = une vue, un second clic sur la carte active revient à « Tous ». Les nombres viennent
 * du serveur (`facets.views`), comptés sur tous les téléchargements de la recherche en cours.
 *
 * @param {Object} props
 * @param {{ all: number, xlsx: number, pdf: number, expiring: number }} [props.counts] - absents : squelettes
 * @param {{ format?: string, expiring?: boolean }} props.filters
 * @param {(view: 'all'|'xlsx'|'pdf'|'expiring') => void} props.onSelect
 */
export default function DownloadViews({ counts, filters, onSelect }) {
  const { t } = useTranslation('downloads');
  const current = viewOf(filters);

  const hintOf = (view) => {
    if (!counts) return undefined;
    if (view === 'all') return t('views.allHint');
    if (view === 'expiring') return t('views.expiringHint', { count: EXPIRY_WARNING_DAYS });
    return counts.all > 0 ? t('views.share', { percent: Math.round((counts[view] / counts.all) * 100) }) : undefined;
  };

  return (
    <section aria-label={t('views.label')}>
      {/* Téléphone : deux par deux ; tablette et au-delà : les quatre sur une ligne. */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
        {CARDS.map(({ view, Icon, tone }) => {
          const label = t(`views.${view}`);
          const hint = hintOf(view);
          return (
            <StatCard
              key={view}
              variant="kpi"
              label={label}
              value={counts?.[view]}
              hint={hint}
              name={counts ? t('views.reading', { label, value: counts[view], hint: hint ? t('views.readingHint', { hint }) : '' }) : t('views.loading', { label })}
              icon={<Icon className="h-4 w-4 sm:h-5 sm:w-5" />}
              tone={tone}
              loading={!counts}
              active={current === view}
              onClick={() => onSelect(current === view ? 'all' : view)}
            />
          );
        })}
      </div>
    </section>
  );
}
