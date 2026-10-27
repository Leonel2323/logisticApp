import { useTranslation } from 'react-i18next';
import { PlusIcon, SearchIcon, UsersIcon } from './icons';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

/**
 * État vide d'une liste, adapté au contexte : des filtres masquent tout
 * (proposer de les effacer) ou rien n'existe encore (proposer de créer).
 *
 * @param {Object} props
 * @param {string} props.title - « Aucun booking trouvé »
 * @param {boolean} props.hasFilters
 * @param {string} props.filteredMessage
 * @param {string} props.emptyMessage - Pour qui peut créer.
 * @param {string} props.readOnlyMessage - Pour qui ne peut que consulter.
 * @param {string} [props.createLabel] - Bouton de création (absent si `onCreate` n'est pas fourni).
 * @param {() => void} props.onReset
 * @param {() => void} [props.onCreate]
 * @param {import('react').ReactNode} [props.icon] - Icône de la ressource quand rien n'existe encore.
 */
export default function EmptyState({ title, hasFilters, filteredMessage, emptyMessage, readOnlyMessage, createLabel, onReset, onCreate, icon }) {
  const { t } = useTranslation('common');
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500" aria-hidden="true">
        {hasFilters ? <SearchIcon className="h-6 w-6" /> : icon ?? <UsersIcon className="h-6 w-6" />}
      </span>
      <h2 className="mt-4 text-base font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 max-w-sm text-sm text-slate-500">{hasFilters ? filteredMessage : onCreate ? emptyMessage : readOnlyMessage}</p>
      {hasFilters ? (
        <button
          type="button"
          onClick={onReset}
          className={`mt-5 min-h-11 cursor-pointer rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 ${FOCUS_RING}`}
        >
          {t('list.clearFilters')}
        </button>
      ) : (
        onCreate && (
          <button
            type="button"
            onClick={onCreate}
            className={`mt-5 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 ${FOCUS_RING}`}
          >
            <PlusIcon className="h-4 w-4" />
            {createLabel}
          </button>
        )
      )}
    </div>
  );
}
