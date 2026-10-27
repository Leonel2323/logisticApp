import { useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useFromHere } from '../../hooks/useReturnTo';
import { getBookings } from '../../services/bookingService';
import { getClients } from '../../services/clientService';
import { getContainers } from '../../services/containerService';
import { SearchIcon, XIcon } from '../icons';
import { FOCUS_RING } from './Panel';

const MIN_LENGTH = 2;
const PER_GROUP = 5;

// Chaque groupe : sa permission de lecture, sa recherche serveur (numéro, nom, code…) et sa fiche.
const GROUPS = [
  {
    key: 'bookings',
    permission: 'bookings:read',
    fetch: (search) => getBookings({ search, limit: PER_GROUP }).then((data) => data.bookings),
    option: (booking) => ({ id: booking.id, label: booking.booking_number, hint: [booking.shipping_company, booking.client_name].filter(Boolean).join(' · '), to: `/bookings/${booking.id}` }),
  },
  {
    key: 'containers',
    permission: 'containers:read',
    fetch: (search) => getContainers({ search, limit: PER_GROUP }).then((data) => data.containers),
    option: (container) => ({
      id: container.id,
      label: container.container_number,
      hint: [container.type, container.client_name ?? container.client?.name].filter(Boolean).join(' · '),
      to: `/containers/${container.id}`,
    }),
  },
  {
    key: 'clients',
    permission: 'clients:read',
    fetch: (search) => getClients({ search, limit: PER_GROUP }).then((data) => data.clients),
    option: (client) => ({ id: client.id, label: client.name, hint: client.code, to: `/clients/${client.id}` }),
  },
];

function useGroupSearch(group, search, enabled) {
  return useQuery({
    queryKey: ['dashboard-search', group.key, search],
    queryFn: () => group.fetch(search),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
}

/**
 * Recherche rapide (combobox ARIA) : numéro de booking, numéro de conteneur ou client, côté
 * serveur. Flèches pour parcourir, Entrée pour ouvrir la fiche, Échap pour fermer.
 */
export default function QuickSearch() {
  const { t } = useTranslation('dashboard');
  const { can } = useAuth();
  const navigate = useNavigate();
  const linkState = useFromHere();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef(null);
  const listId = useId();
  const statusId = useId();

  const term = text.trim();
  const search = useDebouncedValue(term, 250);
  const ready = search.length >= MIN_LENGTH;
  const allowed = GROUPS.filter((group) => can(group.permission));

  // Un appel par groupe autorisé ; l'ordre des hooks reste fixe (les groupes non autorisés sont désactivés).
  const results = [
    useGroupSearch(GROUPS[0], search, ready && can(GROUPS[0].permission)),
    useGroupSearch(GROUPS[1], search, ready && can(GROUPS[1].permission)),
    useGroupSearch(GROUPS[2], search, ready && can(GROUPS[2].permission)),
  ];

  const sections = GROUPS.map((group, index) => ({ group, query: results[index] }))
    .filter(({ group }) => allowed.includes(group))
    .map(({ group, query }) => ({ key: group.key, options: (query.data ?? []).map(group.option), failed: query.isError }));
  const options = sections.flatMap((section) => section.options.map((option) => ({ ...option, group: section.key })));
  const loading = term.length >= MIN_LENGTH && (term !== search || results.some((query) => query.isFetching));
  const failed = sections.some((section) => section.failed);
  const expanded = open && term.length >= MIN_LENGTH;

  const go = (option) => {
    setOpen(false);
    navigate(option.to, { state: linkState });
  };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!expanded || options.length === 0) return;
      event.preventDefault();
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((index) => (index + delta + options.length) % options.length);
    } else if (event.key === 'Enter') {
      if (expanded && options[activeIndex]) {
        event.preventDefault();
        go(options[activeIndex]);
      }
    } else if (event.key === 'Escape') {
      if (expanded) {
        event.preventDefault();
        setOpen(false);
      } else if (text) {
        setText('');
      }
    }
  };

  let status = '';
  if (term.length > 0 && term.length < MIN_LENGTH) status = t('search.tooShort', { count: MIN_LENGTH });
  else if (expanded && loading) status = t('search.loading');
  else if (expanded && failed && options.length === 0) status = t('search.failed');
  else if (expanded && options.length === 0) status = t('search.none');
  else if (expanded) status = t('search.results', { count: options.length });

  let position = -1;
  return (
    <div className="relative w-full">
      <label htmlFor={`${listId}-input`} className="sr-only">
        {t('search.label')}
      </label>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-slate-400" />
        <input
          ref={inputRef}
          id={`${listId}-input`}
          type="search"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-describedby={statusId}
          aria-activedescendant={expanded && options[activeIndex] ? `${listId}-${activeIndex}` : undefined}
          value={text}
          placeholder={t('search.placeholder')}
          onChange={(event) => {
            setText(event.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          className={`min-h-11 w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-10 text-base text-slate-900 shadow-sm placeholder:text-slate-500 sm:text-sm [&::-webkit-search-cancel-button]:hidden ${FOCUS_RING}`}
        />
        {text && (
          <button
            type="button"
            aria-label={t('search.clear')}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setText('');
              inputRef.current?.focus();
            }}
            className={`absolute top-1/2 right-1 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 ${FOCUS_RING}`}
          >
            <XIcon className="h-4 w-4" />
          </button>
        )}
      </div>
      <p id={statusId} role="status" aria-live="polite" className="sr-only">
        {status}
      </p>

      <div
        id={listId}
        role="listbox"
        aria-label={t('search.label')}
        hidden={!expanded}
        className="absolute inset-x-0 top-full z-30 mt-1 max-h-96 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
      >
        {expanded &&
          (options.length === 0 ? (
            <p className="px-3 py-3 text-sm text-slate-500">{status}</p>
          ) : (
            sections
              .filter((section) => section.options.length > 0)
              .map((section) => (
                <div key={section.key} role="group" aria-labelledby={`${listId}-${section.key}`}>
                  <p id={`${listId}-${section.key}`} className="px-3 pt-2 pb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    {t(`search.groups.${section.key}`)}
                  </p>
                  {section.options.map((option) => {
                    position += 1;
                    const index = position;
                    return (
                      <div
                        key={`${section.key}-${option.id}`}
                        id={`${listId}-${index}`}
                        role="option"
                        aria-selected={index === activeIndex}
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => go(option)}
                        className={`flex min-h-11 cursor-pointer flex-col justify-center px-3 py-1.5 ${index === activeIndex ? 'bg-slate-100' : ''}`}
                      >
                        <span className="text-sm font-medium break-all text-slate-900">{option.label}</span>
                        {option.hint && <span className="text-xs text-slate-500">{option.hint}</span>}
                      </div>
                    );
                  })}
                </div>
              ))
          ))}
      </div>
    </div>
  );
}
