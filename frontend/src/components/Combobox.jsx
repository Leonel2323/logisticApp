import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckIcon, ChevronDownIcon, XIcon } from './icons';

/**
 * @typedef {Object} ComboboxOption
 * @property {string} value
 * @property {string} label
 * @property {string} [hint] - Information secondaire (ex. code client).
 */

// Comparaison sans casse ni accents ; un caractère normalisé par caractère
// d'origine, pour pouvoir surligner le passage trouvé dans le libellé affiché.
function fold(text) {
  return [...text].map((char) => char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().charAt(0) || char);
}

function Highlight({ text, query }) {
  const needle = fold(query.trim()).join('');
  if (!needle) return text;
  const chars = [...text];
  const index = fold(text).join('').indexOf(needle);
  if (index < 0) return text;
  return (
    <>
      {chars.slice(0, index).join('')}
      <mark className="rounded-sm bg-amber-100 font-semibold text-slate-900">{chars.slice(index, index + needle.length).join('')}</mark>
      {chars.slice(index + needle.length).join('')}
    </>
  );
}

// Liste dans une fenêtre : hauteur maximale, écart avec le champ et marge avec le bord de l'écran (px).
const LIST_MAX_HEIGHT = 256;
const LIST_GAP = 4;
const SCREEN_MARGIN = 8;

/**
 * Dans une fenêtre (qui défile et couperait une liste posée en absolu), la liste flotte en position
 * fixe sous le champ, ou au-dessus quand la place manque dessous ; elle reste dans la fenêtre (DOM),
 * donc lue par les aides techniques malgré `aria-modal`. Hors fenêtre : null (liste dans le flux).
 */
function useDialogPlacement(open, anchorRef) {
  const [inDialog, setInDialog] = useState(false);
  const [placement, setPlacement] = useState(null);
  useLayoutEffect(() => {
    setInDialog(Boolean(anchorRef.current?.closest('[role="dialog"], [role="alertdialog"]')));
  }, [anchorRef]);
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (!open || !inDialog) {
      setPlacement(null);
      return undefined;
    }
    function update() {
      const rect = anchor.getBoundingClientRect();
      const screenHeight = window.innerHeight;
      const below = screenHeight - rect.bottom - LIST_GAP - SCREEN_MARGIN;
      const above = rect.top - LIST_GAP - SCREEN_MARGIN;
      const upwards = below < LIST_MAX_HEIGHT && above > below;
      setPlacement({
        position: 'fixed',
        left: rect.left,
        width: rect.width,
        maxHeight: Math.max(0, Math.min(LIST_MAX_HEIGHT, upwards ? above : below)),
        ...(upwards ? { bottom: screenHeight - rect.top + LIST_GAP } : { top: rect.bottom + LIST_GAP }),
      });
    }
    update();
    // La fenêtre ou la page défile, l'écran change de taille : la liste suit le champ.
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open, inDialog, anchorRef]);
  // Avant la première mesure, la liste est déjà hors du flux (invisible) : elle ne fait jamais
  // apparaître la barre de défilement de la fenêtre, qui fausserait la largeur mesurée.
  return inDialog ? (placement ?? { position: 'fixed', visibility: 'hidden' }) : null;
}

const VARIANTS = {
  form: {
    wrapper: 'flex flex-col gap-1',
    label: 'text-sm font-medium text-slate-700',
  },
  filter: {
    wrapper: 'flex w-full flex-col gap-1 sm:w-64',
    label: 'text-xs font-medium text-slate-600',
  },
};

/**
 * Champ « recherche + liste déroulante » accessible (WAI-ARIA APG, combobox à
 * liste) : on tape pour filtrer, ou on ouvre la liste et on choisit. Clavier :
 * ↓/↑ pour parcourir, Entrée pour choisir, Échap pour fermer, Début/Fin.
 *
 * @param {Object} props
 * @param {string} props.id
 * @param {string} props.label
 * @param {string} props.value - Valeur choisie ('' si aucune).
 * @param {string|null} [props.selectedLabel] - Libellé affiché pour `value`.
 * @param {ComboboxOption[]} props.options
 * @param {(value: string) => void} props.onChange - '' quand la sélection est effacée.
 * @param {(query: string) => void} [props.onSearch] - Recherche côté serveur : les
 *   options reçues sont alors affichées telles quelles (pas de filtre local).
 * @param {boolean} [props.loading=false] - Avec onSearch : vrai tant que les résultats de
 *   la saisie en cours ne sont pas arrivés (attente de frappe comprise). Entrée est
 *   alors ignorée : on ne choisit jamais un résultat de la recherche précédente.
 * @param {string} [props.placeholder] - par défaut « Rechercher… », dans la langue de l'interface
 * @param {string} [props.emptyMessage] - par défaut « Aucun résultat. »
 * @param {boolean} [props.creatable=false] - Proposer « Utiliser « saisie » » pour une valeur absente de la liste.
 * @param {boolean} [props.required=false]
 * @param {string} [props.hint]
 * @param {string} [props.error]
 * @param {boolean} [props.disabled=false]
 * @param {'form'|'filter'} [props.variant='form']
 * @param {boolean} [props.autoFocus=false] - Premier champ d'une page de formulaire.
 * @param {import('react').RefObject} [props.inputRef] - Saisie exposée (ex. focus initial d'une fenêtre).
 */
export default function Combobox({
  id,
  label,
  value,
  selectedLabel = null,
  options,
  onChange,
  onSearch,
  loading = false,
  placeholder,
  emptyMessage,
  creatable = false,
  required = false,
  hint,
  error,
  disabled = false,
  variant = 'form',
  autoFocus = false,
  inputRef: externalInputRef,
}) {
  const { t } = useTranslation('common');
  const listboxId = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const ownInputRef = useRef(null);
  const inputRef = externalInputRef ?? ownInputRef;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const styles = VARIANTS[variant];
  const anchorRef = useRef(null);
  const placement = useDialogPlacement(open, anchorRef);

  const items = useMemo(() => {
    const needle = fold(query.trim()).join('');
    const matches = onSearch || !needle ? options : options.filter((option) => fold(option.label).join('').includes(needle));
    const typed = query.trim();
    const exists = options.some((option) => fold(option.label).join('') === fold(typed).join(''));
    return creatable && typed && !exists ? [...matches, { value: typed, label: t('list.useTyped', { value: typed }), created: true }] : matches;
  }, [options, query, onSearch, creatable, t]);

  const optionId = (index) => `${listboxId}-option-${index}`;
  const resultCount = items.filter((item) => !item.created).length;
  // Recherche serveur en cours : la liste affichée est celle de la saisie précédente.
  const stale = Boolean(onSearch) && loading;

  // Résultats de la saisie en cours arrivés : le premier devient actif (Entrée le choisit).
  const wasLoading = useRef(loading);
  useEffect(() => {
    if (wasLoading.current && !loading && onSearch && open) {
      setActiveIndex(query.trim() && items.length > 0 ? 0 : -1);
    }
    wasLoading.current = loading;
  }, [loading, onSearch, open, query, items.length]);

  // L'option active reste visible quand on parcourt une longue liste au clavier.
  useEffect(() => {
    if (open && activeIndex >= 0) document.getElementById(optionId(activeIndex))?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeIndex]);

  function openList() {
    if (disabled || open) return;
    setOpen(true);
    setQuery('');
    setActiveIndex(-1);
    onSearch?.('');
  }

  function close() {
    setOpen(false);
    setQuery('');
    setActiveIndex(-1);
    // La prochaine ouverture repart de la liste complète, pas de l'ancienne recherche.
    if (query) onSearch?.('');
  }

  function select(item) {
    onChange(item.value);
    close();
    inputRef.current?.focus();
  }

  function handleInput(event) {
    const next = event.target.value;
    setQuery(next);
    setOpen(true);
    // Recherche serveur : l'option active attend les résultats de cette saisie.
    setActiveIndex(!onSearch && next.trim() ? 0 : -1);
    onSearch?.(next);
  }

  function move(delta) {
    if (items.length === 0 || stale) return;
    setActiveIndex((current) => {
      if (current < 0) return delta > 0 ? 0 : items.length - 1;
      return (current + delta + items.length) % items.length;
    });
  }

  function handleKeyDown(event) {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!open) openList();
        else move(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (!open) openList();
        else move(-1);
        break;
      case 'Home':
        if (open && items.length) {
          event.preventDefault();
          setActiveIndex(0);
        }
        break;
      case 'End':
        if (open && items.length) {
          event.preventDefault();
          setActiveIndex(items.length - 1);
        }
        break;
      case 'Enter':
        // Liste ouverte : Entrée choisit, elle n'envoie jamais le formulaire.
        if (open) {
          event.preventDefault();
          if (!stale && items[activeIndex]) select(items[activeIndex]);
        }
        break;
      case 'Escape':
        if (open) {
          event.preventDefault();
          close();
        }
        break;
      default:
    }
  }

  // Le focus quitte la saisie (Tab, clic ailleurs, bouton Effacer) : la liste se ferme.
  // Les clics dans la liste et sur le chevron ne déplacent pas le focus (onMouseDown).
  function handleBlur() {
    // Saisie libre : quitter le champ (Tab) garde ce qui a été tapé, avec
    // l'orthographe existante si elle correspond (« msc » → « MSC »).
    const typed = query.trim();
    if (creatable && typed) {
      const match = options.find((option) => fold(option.label).join('') === fold(typed).join(''));
      onChange(match ? match.value : typed);
    }
    close();
  }

  function clear() {
    onChange('');
    close();
    inputRef.current?.focus();
  }

  const describedBy = error ? errorId : hint ? hintId : undefined;
  const showClear = Boolean(value) && !disabled;

  return (
    <div className={styles.wrapper}>
      <label htmlFor={id} className={styles.label}>
        {label}
        {required && <span className="text-red-600" aria-hidden="true"> *</span>}
      </label>
      <div ref={anchorRef} className="relative">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={open && activeIndex >= 0 ? optionId(activeIndex) : undefined}
          aria-required={required || undefined}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          autoComplete="off"
          spellCheck={false}
          // autoFocus voulu : premier champ d'une page dédiée à la saisie.
          autoFocus={autoFocus}
          disabled={disabled}
          value={open ? query : (selectedLabel ?? '')}
          placeholder={open && selectedLabel ? selectedLabel : (placeholder ?? t('list.search'))}
          onChange={handleInput}
          onClick={openList}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          // Place réservée à droite pour le chevron, la croix et l'indicateur de recherche :
          // le texte ne passe jamais dessous.
          className={`min-h-11 w-full rounded border bg-white py-2 pl-3 text-base text-slate-900 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:bg-slate-50 sm:text-sm ${
            showClear ? (loading ? 'pr-24 sm:pr-20' : 'pr-20 sm:pr-16') : loading ? 'pr-14' : 'pr-9'
          } ${error ? 'border-red-400' : 'border-slate-300'}`}
        />
        <div className="absolute inset-y-0 right-1 flex items-center">
          {loading && (
            <span
              className="mr-1 h-4 w-4 rounded-full border-2 border-slate-300 border-t-slate-600 motion-safe:animate-spin"
              aria-hidden="true"
            />
          )}
          {showClear && (
            <button
              type="button"
              onClick={clear}
              aria-label={t('list.clearField', { label })}
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:h-8 sm:w-8"
            >
              <XIcon className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (open) close();
              else {
                openList();
                inputRef.current?.focus();
              }
            }}
            className="flex h-8 w-7 cursor-pointer items-center justify-center text-slate-400 disabled:cursor-not-allowed"
          >
            <ChevronDownIcon className={`h-4 w-4 motion-safe:transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {open && (
          <ul
            id={listboxId}
            role="listbox"
            aria-label={label}
            style={placement ?? undefined}
            className={`${placement ? 'z-60' : 'absolute z-30 mt-1 max-h-64 w-full min-w-56'} overflow-auto overscroll-contain rounded-lg border border-slate-200 bg-white py-1 shadow-lg ring-1 ring-slate-900/5`}
          >
            {items.length === 0 ? (
              <li role="option" aria-disabled="true" aria-selected="false" className="px-3 py-2.5 text-sm text-slate-500">
                {loading ? t('list.searching') : (emptyMessage ?? t('list.noResults'))}
              </li>
            ) : (
              items.map((item, index) => {
                const active = index === activeIndex;
                const chosen = !item.created && item.value === value;
                return (
                  <li
                    key={`${item.created ? 'new' : 'opt'}-${item.value}`}
                    id={optionId(index)}
                    role="option"
                    aria-selected={active}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => select(item)}
                    className={`flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 text-sm sm:min-h-10 ${
                      active ? 'bg-slate-100 text-slate-900' : 'text-slate-700'
                    } ${item.created ? 'border-t border-slate-100 font-medium' : ''}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block break-words">{item.created ? item.label : <Highlight text={item.label} query={query} />}</span>
                      {item.hint && <span className="block text-xs text-slate-600">{item.hint}</span>}
                    </span>
                    {chosen && <CheckIcon className="h-4 w-4 text-slate-700" />}
                  </li>
                );
              })
            )}
          </ul>
        )}
        {open && (
          <span role="status" className="sr-only">
            {loading ? '' : `${resultCount} résultat${resultCount > 1 ? 's' : ''}`}
          </span>
        )}
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-xs text-red-600">
          {error}
        </p>
      ) : (
        hint && (
          <p id={hintId} className="text-xs text-slate-500">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
