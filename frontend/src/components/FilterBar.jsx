import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Combobox from './Combobox';
import { ChevronDownIcon, FilterIcon } from './icons';

const DEBOUNCE_MS = 300;

/**
 * @typedef {Object} FilterFieldOption
 * @property {string} value
 * @property {string} label
 */

/**
 * @typedef {Object} FilterField
 * @property {string} key - Clé du filtre (correspond à une entrée de `filters`).
 * @property {string} label - Libellé affiché au-dessus du champ.
 * @property {'select'|'text'|'combobox'|'period'} type
 * @property {{ key: string, label: string, min?: string, max?: string }} [from] - period : début
 *   (clé du filtre, libellé lu, bornes AAAA-MM-JJ).
 * @property {{ key: string, label: string, min?: string, max?: string }} [to] - period : fin.
 * @property {FilterFieldOption[]} [options] - Requis si `type === 'select'` ou `'combobox'`.
 * @property {string} [placeholder]
 * @property {string|null} [selectedLabel] - combobox : libellé de la valeur choisie.
 * @property {(query: string) => void} [onSearch] - combobox : recherche côté serveur.
 * @property {boolean} [loading] - combobox : recherche en cours.
 * @property {boolean} [primary] - `collapsible` : champ toujours visible sur mobile (ex. recherche).
 * @property {boolean} [grow] - text : le champ prend la place libre de sa ligne (texte d'aide long).
 * @property {number} [maxLength=100] - text : longueur maximale (celle des recherches de l'API).
 */

/**
 * Barre de filtres générique et réutilisable : le jeu de champs affichés est
 * entièrement défini par `fields`, pas codé en dur pour une ressource donnée.
 * Pour la page Bookings, `fields` sera par exemple :
 * [
 *   { key: 'status', label: 'Statut', type: 'select', options: [
 *       { value: 'en_cours', label: 'En cours' },
 *       { value: 'cloture', label: 'Clôturé' },
 *       { value: 'retard', label: 'En retard' },
 *     ] },
 *   { key: 'shipping_company', label: 'Compagnie maritime', type: 'select', options: [...] },
 *   { key: 'client_id', label: 'Client', type: 'select', options: [...] },
 *   { key: 'search', label: 'Recherche', type: 'text', placeholder: 'Numéro, compagnie...' },
 * ]
 *
 * @param {Object} props
 * @param {FilterField[]} props.fields
 * @param {Object<string, string>} props.filters - Valeurs courantes, indexées par `key` de champ.
 * @param {(key: string, value: string) => void} props.onFilterChange
 * @param {() => void} props.onReset
 * @param {boolean} [props.collapsible=false] - Sous 1024 px (téléphones, y compris en paysage,
 *   et tablettes en portrait), seuls les champs `primary`
 *   restent visibles ; les autres se déplient par un bouton « Filtres » qui compte ceux actifs.
 */
export default function FilterBar({ fields, filters, onFilterChange, onReset, collapsible = false }) {
  const { t } = useTranslation('common');
  const [open, setOpen] = useState(false);
  const regionId = useId();

  function renderField(field) {
    const value = filters[field.key] ?? '';
    if (field.type === 'select') return <SelectFilter key={field.key} field={field} value={value} onChange={onFilterChange} />;
    if (field.type === 'period') return <PeriodFilter key={field.key} field={field} filters={filters} onChange={onFilterChange} />;
    if (field.type === 'combobox') {
      // Recherche + liste déroulante (client, compagnie…) : on tape ou on choisit.
      return (
        <Combobox
          key={field.key}
          id={`filter-${field.key}`}
          variant="filter"
          label={field.label}
          value={String(value)}
          selectedLabel={field.selectedLabel ?? (value ? String(value) : null)}
          options={field.options || []}
          onSearch={field.onSearch}
          loading={field.loading}
          placeholder={field.placeholder || t('list.all')}
          onChange={(next) => onFilterChange(field.key, next)}
        />
      );
    }
    return <TextFilter key={field.key} field={field} value={value} onChange={onFilterChange} />;
  }

  const resetButton = (
    <button
      type="button"
      onClick={onReset}
      className="min-h-11 w-full cursor-pointer rounded border border-slate-300 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
    >
      {t('list.reset')}
    </button>
  );

  if (!collapsible) {
    return (
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4">
        {fields.map(renderField)}
        {resetButton}
      </div>
    );
  }

  const hasValue = (key) => filters[key] !== undefined && filters[key] !== null && filters[key] !== '';
  // Une période compte pour un seul filtre, qu'une borne ou les deux soient posées.
  const isActive = (field) => (field.type === 'period' ? hasValue(field.from.key) || hasValue(field.to.key) : hasValue(field.key));
  const primary = fields.filter((field) => field.primary);
  const secondary = fields.filter((field) => !field.primary);
  const active = secondary.filter(isActive).length;
  const anyActive = fields.some(isActive);
  // Le nom accessible commence par le texte visible (« Filtres ») et dit combien sont actifs.
  const toggleLabel = active > 0 ? t('list.filtersActive', { count: active }) : t('list.filters');

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4">
      {primary.map(renderField)}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={regionId}
        aria-label={toggleLabel}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 lg:hidden"
      >
        <FilterIcon className="h-4 w-4" />
        {t('list.filters')}
        {active > 0 && (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-slate-900 px-1.5 text-xs font-semibold tabular-nums text-white">
            {active}
          </span>
        )}
        <ChevronDownIcon className={`h-4 w-4 motion-safe:transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {/* Mobile : « Réinitialiser » reste à portée dès qu'un filtre est actif, même replié. */}
      {anyActive && <div className="contents lg:hidden">{resetButton}</div>}
      {/* « contents » : les champs repliés restent des éléments de la même ligne flexible. */}
      <div id={regionId} className={open ? 'contents' : 'hidden lg:contents'}>
        {secondary.map(renderField)}
        <div className="hidden lg:contents">{resetButton}</div>
      </div>
    </div>
  );
}

function SelectFilter({ field, value, onChange }) {
  const { t } = useTranslation('common');
  return (
    <div className="flex w-full flex-col gap-1 sm:w-auto">
      <label htmlFor={`filter-${field.key}`} className="text-xs font-medium text-slate-600">
        {field.label}
      </label>
      <div className="relative">
        <select
          id={`filter-${field.key}`}
          value={value}
          onChange={(e) => onChange(field.key, e.target.value)}
          className="min-h-11 w-full cursor-pointer appearance-none rounded border border-slate-300 bg-white py-2 pl-3 pr-9 text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          <option value="">{field.placeholder || t('list.all')}</option>
          {(field.options || []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDownIcon className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      </div>
    </div>
  );
}

/**
 * Période : deux jours (« [début] au [fin] ») sous un seul libellé visible, pour tenir sur une
 * ligne avec les autres filtres. Sélecteurs natifs du navigateur (clavier, lecteur d'écran,
 * calendrier mobile) ; chaque borne garde son libellé lu (« Du », « Au »). Le navigateur ne
 * renvoie une valeur que pour une date complète : chaque changement s'applique aussitôt, un
 * champ vidé retire la borne.
 */
function PeriodFilter({ field, filters, onChange }) {
  const { t } = useTranslation('common');
  const input =
    'min-h-11 w-full min-w-0 cursor-pointer rounded border border-slate-300 bg-white px-3 py-2 text-base tabular-nums text-slate-900 sm:w-40 sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400';
  const bound = (part) => (
    <>
      <label htmlFor={`filter-${part.key}`} className="sr-only">
        {part.label}
      </label>
      <input
        id={`filter-${part.key}`}
        type="date"
        value={filters[part.key] ?? ''}
        min={part.min || undefined}
        max={part.max || undefined}
        onChange={(e) => onChange(part.key, e.target.value)}
        className={input}
      />
    </>
  );
  return (
    <fieldset className="flex w-full min-w-0 flex-col gap-1 sm:w-auto">
      <legend className="mb-1 text-xs font-medium text-slate-600">{field.label}</legend>
      <div className="flex items-center gap-2">
        {bound(field.from)}
        <span className="shrink-0 text-sm text-slate-500" aria-hidden="true">
          {t('list.periodTo')}
        </span>
        {bound(field.to)}
      </div>
    </fieldset>
  );
}

function TextFilter({ field, value, onChange }) {
  const [localValue, setLocalValue] = useState(value);
  const timeoutRef = useRef(null);

  // Si la valeur externe change (ex: onReset côté parent), on resynchronise
  // l'affichage et on annule tout debounce en vol pour éviter qu'il écrase
  // la réinitialisation avec une saisie désormais obsolète.
  useEffect(() => {
    setLocalValue(value);
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const handleChange = (e) => {
    const next = e.target.value;
    setLocalValue(next);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => onChange(field.key, next), DEBOUNCE_MS);
  };

  return (
    <div className={`flex w-full flex-col gap-1 ${field.grow ? 'sm:min-w-72 sm:flex-1' : 'sm:w-auto'}`}>
      <label htmlFor={`filter-${field.key}`} className="text-xs font-medium text-slate-600">
        {field.label}
      </label>
      <input
        id={`filter-${field.key}`}
        type="text"
        value={localValue}
        placeholder={field.placeholder}
        maxLength={field.maxLength ?? 100}
        onChange={handleChange}
        className="min-h-11 rounded border border-slate-300 px-3 py-2 text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
      />
    </div>
  );
}
