import { useEffect, useState } from 'react';

// Grand écran : même seuil que la barre latérale permanente (Layout, Tailwind lg).
export const DESKTOP_QUERY = '(min-width: 1024px)';

const matches = (query) => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;

/**
 * Vrai tant que la requête média correspond ; suit les changements (rotation, redimensionnement).
 * Sans matchMedia (anciens navigateurs, tests), faux : la présentation mobile, qui convient partout.
 * @param {string} query - ex. '(min-width: 1024px)'
 */
export function useMediaQuery(query) {
  const [value, setValue] = useState(() => matches(query));

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const list = window.matchMedia(query);
    const handleChange = (event) => setValue(event.matches);
    setValue(list.matches);
    list.addEventListener('change', handleChange);
    return () => list.removeEventListener('change', handleChange);
  }, [query]);

  return value;
}
