const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2';

// Teintes des indicateurs : pastille d'icône claire, trait d'accent quand le filtre est actif.
const TONES = {
  slate: { chip: 'bg-slate-100 text-slate-600', ring: 'ring-slate-900' },
  emerald: { chip: 'bg-emerald-50 text-emerald-600', ring: 'ring-emerald-600' },
  blue: { chip: 'bg-blue-50 text-blue-600', ring: 'ring-blue-600' },
  amber: { chip: 'bg-amber-50 text-amber-600', ring: 'ring-amber-600' },
  red: { chip: 'bg-red-50 text-red-600', ring: 'ring-red-600' },
  sky: { chip: 'bg-sky-50 text-sky-600', ring: 'ring-sky-600' },
  violet: { chip: 'bg-violet-50 text-violet-600', ring: 'ring-violet-600' },
  teal: { chip: 'bg-teal-50 text-teal-600', ring: 'ring-teal-600' },
};

/**
 * Carte d'indicateur réutilisable.
 *
 * Variante `code` (par défaut, fiche booking) : `code` sert de nom accessible (aria-label)
 * et est aussi affiché, pour que le libellé lu et le libellé vu coïncident.
 *
 * Variante `kpi` (tableaux de bord) : libellé, valeur, indication, icône teintée. Avec
 * `onClick`, la carte devient un filtre rapide (bouton bascule, `active` = filtre appliqué).
 * Pendant `loading`, un squelette remplace la valeur : jamais un faux zéro.
 *
 * @param {Object} props
 * @param {'code'|'kpi'} [props.variant='code']
 * @param {string} [props.code] - variante code : nom accessible exact, ex. "QTE_BK".
 * @param {string} props.label - Libellé lisible, ex. "Quantité prévue".
 * @param {number|string} props.value
 * @param {string} [props.hint] - Information secondaire sous la valeur.
 * @param {import('react').ReactNode} [props.icon] - variante kpi : icône décorative.
 * @param {'slate'|'emerald'|'blue'|'amber'|'red'|'sky'|'violet'|'teal'} [props.tone='slate']
 * @param {() => void} [props.onClick] - variante kpi : filtre rapide.
 * @param {boolean} [props.active=false]
 * @param {boolean} [props.loading=false]
 * @param {string} [props.name] - variante kpi : nom accessible déjà rédigé (page traduite) ; sinon lecture en français.
 */
export default function StatCard({ variant = 'code', code, label, value, hint, icon, tone = 'slate', onClick, active = false, loading = false, name }) {
  if (variant === 'kpi') {
    return <KpiCard label={label} value={value} hint={hint} icon={icon} tone={tone} onClick={onClick} active={active} loading={loading} name={name} />;
  }
  return (
    <div role="group" aria-label={code} className="min-w-0 rounded-lg border border-slate-200 bg-white p-3 sm:p-4">
      <span className="label block text-xs leading-tight font-medium text-slate-600 sm:text-sm">{label}</span>
      <span className="value mt-1 block text-2xl font-semibold tabular-nums text-slate-900 sm:text-3xl">{value}</span>
      <span className="mt-1 block font-mono text-xs break-words text-slate-500">
        {code}
        {/* Sur mobile (cartes étroites), l'indication passe sous le code. */}
        {hint && (
          <span className="block font-sans sm:inline">
            <span className="hidden sm:inline"> · </span>
            {hint}
          </span>
        )}
      </span>
    </div>
  );
}

function KpiCard({ label, value, hint, icon, tone, onClick, active, loading, name: givenName }) {
  const colors = TONES[tone] ?? TONES.slate;
  // Nom lu d'un seul tenant et ponctué (« Disponibles : 22 (59 % de la flotte) ») : sans lui,
  // le lecteur d'écran collerait libellé, valeur et indication.
  const name = givenName ?? (loading ? `${label} : chargement…` : `${label} : ${value}${hint ? ` (${hint})` : ''}`);
  const body = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-xs font-medium leading-tight break-words hyphens-auto text-slate-600 sm:text-sm">{label}</span>
        {icon && (
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:h-9 sm:w-9 ${colors.chip}`} aria-hidden="true">
            {icon}
          </span>
        )}
      </span>
      {loading ? (
        <span className="mt-2 block h-8 w-16 rounded-md bg-slate-200 motion-safe:animate-pulse sm:h-9" aria-hidden="true" />
      ) : (
        <span className="mt-1 block text-2xl font-semibold tabular-nums tracking-tight text-slate-900 sm:text-3xl">{value}</span>
      )}
      <span className="mt-1 block min-h-4 text-xs text-slate-500">{loading ? '' : hint}</span>
    </>
  );
  const base = 'flex min-w-0 flex-col rounded-xl border bg-white p-3 text-left shadow-sm sm:p-4';

  if (!onClick) {
    return (
      <div role="group" aria-label={name} aria-busy={loading || undefined} className={`${base} border-slate-200`}>
        {body}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={name}
      aria-pressed={active}
      aria-busy={loading || undefined}
      className={`${base} cursor-pointer transition hover:border-slate-300 hover:shadow-md active:scale-[0.99] motion-reduce:transform-none ${FOCUS_RING} ${
        active ? `border-transparent ring-2 ${colors.ring}` : 'border-slate-200'
      }`}
    >
      {body}
    </button>
  );
}
