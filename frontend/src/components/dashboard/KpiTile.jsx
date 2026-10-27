import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '../../i18n/format';
import { compare } from '../../utils/dashboard';
import { ArrowRightIcon, ChevronRightIcon } from '../icons';
import { FOCUS_RING } from './Panel';

// Pastille d'icône par teinte ; le rouge est réservé à ce qui est déjà en défaut.
const TONES = {
  slate: 'bg-slate-100 text-slate-700',
  blue: 'bg-blue-50 text-blue-700',
  red: 'bg-red-50 text-red-700',
  teal: 'bg-teal-50 text-teal-700',
  violet: 'bg-violet-50 text-violet-700',
  amber: 'bg-amber-50 text-amber-800',
};

/**
 * Évolution par rapport à la période précédente : flèche + texte (jamais la couleur seule).
 * `goodWhen` : 'up' si une hausse est une bonne nouvelle, 'down' si c'est une baisse, null si
 * neutre (plus d'arrivées n'est ni bien ni mal) : la couleur suit alors l'encre neutre.
 */
export function Delta({ pair, goodWhen = null, days }) {
  const { t } = useTranslation('dashboard');
  const change = compare(pair);
  if (!change) return null;

  const tone = (() => {
    if (!goodWhen || change.direction === 'flat') return 'text-slate-600';
    const good = (change.direction === 'up' || change.direction === 'new') === (goodWhen === 'up');
    return good ? 'text-emerald-700' : 'text-red-700';
  })();
  const rotation = { up: '-rotate-45', new: '-rotate-45', down: 'rotate-45', flat: '' }[change.direction];
  const text =
    change.percent === null
      ? change.direction === 'new'
        ? t('delta.new', { count: change.difference })
        : t('delta.none')
      : t('delta.percent', { value: `${change.percent > 0 ? '+' : ''}${formatNumber(change.percent)}` });

  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${tone}`}>
      {change.direction !== 'flat' && <ArrowRightIcon className={`h-3.5 w-3.5 ${rotation}`} />}
      <span>
        {text} <span className="font-normal text-slate-500">{t('delta.versus', { count: days, previous: formatNumber(pair.previous) })}</span>
      </span>
    </span>
  );
}

/**
 * Indicateur du tableau de bord : libellé, valeur, précision, évolution. Avec `to`, la tuile
 * ouvre la liste filtrée correspondante. Pendant le chargement, un squelette (jamais un faux zéro).
 * @param {{ label: string, value?: number|null, hint?: string, icon?: import('react').ReactNode,
 *   tone?: keyof TONES, to?: string, linkState?: object, delta?: import('react').ReactNode,
 *   loading?: boolean, unavailable?: boolean, emphasis?: boolean }} props
 */
export default function KpiTile({ label, value, hint, icon, tone = 'slate', to, linkState, delta, loading = false, unavailable = false, emphasis = false }) {
  const { t } = useTranslation('dashboard');
  const shown = unavailable ? '—' : formatNumber(value);
  const body = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-sm leading-tight font-medium break-words hyphens-auto text-slate-600">{label}</span>
        {icon && (
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${TONES[tone] ?? TONES.slate}`} aria-hidden="true">
            {icon}
          </span>
        )}
      </span>
      {loading ? (
        <span className="mt-2 block h-9 w-20 rounded-md bg-slate-200 motion-safe:animate-pulse" aria-hidden="true" />
      ) : (
        <span className={`mt-1 block font-semibold tracking-tight text-slate-900 tabular-nums ${emphasis ? 'text-4xl' : 'text-3xl'}`}>{shown}</span>
      )}
      <span className="mt-1 block min-h-5 text-xs text-pretty text-slate-500">{loading ? '' : unavailable ? t('states.unavailableShort') : hint}</span>
      {!loading && !unavailable && delta && <span className="mt-2 block">{delta}</span>}
      {to && !loading && (
        <span className="mt-auto flex items-center gap-1 pt-3 text-xs font-medium text-slate-700">
          {t('kpis.open')}
          <ChevronRightIcon className="h-3.5 w-3.5" />
        </span>
      )}
    </>
  );
  const base = `flex min-w-0 flex-col rounded-xl border bg-white p-4 shadow-sm ${emphasis ? 'border-red-200 ring-1 ring-red-100' : 'border-slate-200'}`;

  if (to && !loading && !unavailable) {
    return (
      <Link to={to} state={linkState} className={`${base} transition hover:border-slate-300 hover:shadow-md ${FOCUS_RING}`}>
        {body}
      </Link>
    );
  }
  return (
    <div className={base} aria-busy={loading || undefined}>
      {body}
    </div>
  );
}
