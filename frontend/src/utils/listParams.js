// Pagination des listes : 10 lignes par défaut (standard CLAUDE.md), 100 au
// maximum côté API.
export const PAGE_SIZES = [10, 20, 50];
export const DEFAULT_PAGE_SIZE = 10;

const MAX_DB_ID = 2147483647;

/** Page et taille lues dans l'URL, nettoyées (une valeur absurde ne doit pas donner un 400). */
export function readPagination(searchParams) {
  const page = Number(searchParams.get('page'));
  const limit = Number(searchParams.get('limit'));
  return {
    page: Number.isInteger(page) && page > 0 ? page : 1,
    limit: PAGE_SIZES.includes(limit) ? limit : DEFAULT_PAGE_SIZE,
  };
}

/** Id lu dans l'URL (texte), ou null s'il ne peut désigner aucune ligne en base. */
export function readId(value) {
  if (!/^[1-9]\d{0,9}$/.test(value ?? '')) return null;
  return Number(value) <= MAX_DB_ID ? value : null;
}

/**
 * Texte non vide lu dans l'URL, ou null. Coupé à `maxLength` (limite des recherches de
 * l'API) : une URL modifiée à la main ne doit pas provoquer un 400.
 */
export function readText(value, maxLength = 100) {
  const text = value?.trim().slice(0, maxLength).trim();
  return text ? text : null;
}
