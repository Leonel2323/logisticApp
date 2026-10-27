import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SearchIcon, XIcon } from './icons';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2';
const SEARCH_DELAY_MS = 300;

/**
 * Recherche de « Mes téléchargements », seul filtre à côté des quatre cartes de la page (DownloadViews) :
 * recherche par nom, envoyée au serveur à la pause de la frappe ; le nombre de résultats est annoncé aux
 * lecteurs d'écran pendant une recherche.
 *
 * @param {Object} props
 * @param {{ search?: string }} props.filters
 * @param {number} props.total - résultats du filtre en cours (annoncé aux lecteurs d'écran)
 * @param {(key: string, value: string) => void} props.onChange - valeur vide : recherche retirée
 */
export default function DownloadFilters({ filters, total, onChange }) {
  const { t } = useTranslation('downloads');
  const [text, setText] = useState(filters.search ?? '');

  // La frappe n'interroge le serveur qu'à la pause ; l'adresse (retour, effacement) reprend la main.
  useEffect(() => {
    if ((filters.search ?? '') !== text.trim()) setText(filters.search ?? '');
    // Seule l'adresse déclenche cette resynchronisation, pas la frappe en cours.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.search]);

  useEffect(() => {
    const next = text.trim();
    if (next === (filters.search ?? '')) return undefined;
    const timer = setTimeout(() => onChange('search', next), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
    // `onChange` change à chaque rendu de la page : seule la frappe relance le délai.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return (
    <section aria-label={t('filter.panel')}>
      <div className="relative md:max-w-md">
        <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={100}
          autoComplete="off"
          aria-label={t('filter.search')}
          placeholder={t('filter.searchPlaceholder')}
          className={`min-h-11 w-full rounded-xl border border-slate-200 bg-white py-2 pl-10 pr-10 text-base text-slate-900 shadow-sm placeholder:text-slate-400 sm:text-sm [&::-webkit-search-cancel-button]:hidden ${FOCUS_RING}`}
        />
        {text && (
          <button
            type="button"
            onClick={() => setText('')}
            aria-label={t('filter.clearSearch')}
            className={`absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 ${FOCUS_RING}`}
          >
            <XIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      <p role="status" className="sr-only">
        {filters.search ? t('filter.results', { count: total }) : ''}
      </p>
    </section>
  );
}
