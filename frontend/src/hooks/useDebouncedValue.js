import { useEffect, useState } from 'react';

/** La valeur, une fois qu'elle n'a plus changé pendant `delay` ms (frappe au clavier). */
export function useDebouncedValue(value, delay = 250) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}
