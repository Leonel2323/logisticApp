import { useCallback, useEffect, useMemo } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';

/**
 * État d'une liste porté par l'URL (filtres, page, taille) : partageable,
 * conservé par le bouton retour.
 *
 * @param {(searchParams: URLSearchParams) => Object} readFilters - Lit et nettoie l'URL.
 */
export function useListParams(readFilters) {
  const [searchParams, setSearchParams] = useSearchParams();
  // L'état de navigation de la page (ex. liste d'origine d'une fiche, pour son
  // « Retour à la liste ») survit aux changements de filtres.
  const { state } = useLocation();
  const filters = useMemo(() => readFilters(searchParams), [readFilters, searchParams]);

  const updateParams = useCallback(
    (patch, options) => {
      setSearchParams((current) => {
        const next = new URLSearchParams(current);
        Object.entries(patch).forEach(([key, value]) => {
          // Page 1 et filtres vides : absents de l'URL, qui reste courte et partageable.
          if (value === undefined || value === null || value === '' || (key === 'page' && Number(value) === 1)) {
            next.delete(key);
          } else {
            next.set(key, String(value));
          }
        });
        return next;
      }, { ...options, state });
    },
    [setSearchParams, state]
  );

  const handleFilterChange = useCallback(
    (key, value) => {
      // La recherche se met à jour au fil de la frappe : pas une entrée d'historique par lettre.
      updateParams({ [key]: value, page: 1 }, { replace: key === 'search' });
    },
    [updateParams]
  );

  const resetFilters = useCallback(() => setSearchParams({}, { state }), [setSearchParams, state]);

  return { filters, updateParams, handleFilterChange, resetFilters };
}

/**
 * Page devenue inexistante (dernière ligne de la dernière page supprimée, URL
 * obsolète) : retour à la dernière page plutôt qu'une liste vide.
 */
export function usePageClamp({ data, isFetching, total, limit, page, updateParams }) {
  const lastPage = Math.max(1, Math.ceil(total / limit));
  useEffect(() => {
    if (data && !isFetching && total > 0 && page > lastPage) {
      updateParams({ page: lastPage }, { replace: true });
    }
  }, [data, isFetching, total, page, lastPage, updateParams]);
}
