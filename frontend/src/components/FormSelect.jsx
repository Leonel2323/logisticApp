import { ChevronDownIcon } from './icons';

/**
 * @typedef {Object} FormSelectOption
 * @property {string|number} value
 * @property {string} label
 */

/**
 * Select de formulaire générique, intégré à react-hook-form.
 *
 * @param {Object} props
 * @param {string} props.label
 * @param {string} props.name
 * @param {Function} props.register - `register` de react-hook-form
 * @param {Object} [props.error] - `formState.errors[name]` (objet avec `.message`)
 * @param {FormSelectOption[]} props.options
 * @param {string} [props.placeholder]
 * @param {boolean} [props.required=false]
 * @param {Object} [props.rules] - Règles de validation RHF. Si omis, `required`
 *   seul génère une règle `required` basique.
 * @param {import('react').ReactNode} [props.hint] - Aide affichée sous le champ (masquée par l'erreur).
 */
export default function FormSelect({
  label,
  name,
  register,
  error,
  options = [],
  placeholder,
  required = false,
  rules,
  hint,
}) {
  const errorId = `${name}-error`;
  const hintId = `${name}-hint`;
  const validationRules = rules ?? (required ? { required: `${label} est requis.` } : {});

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="text-sm font-medium text-slate-700">
        {label}
        {required && <span className="text-red-600" aria-hidden="true"> *</span>}
      </label>
      <div className="relative">
        <select
          id={name}
          aria-required={required || undefined}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          className={`min-h-11 w-full cursor-pointer appearance-none rounded border bg-white py-2 pl-3 pr-9 text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${
            error ? 'border-red-400' : 'border-slate-300'
          }`}
          {...register(name, validationRules)}
        >
          <option value="">{placeholder || 'Sélectionner...'}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDownIcon className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-xs text-red-600">
          {error.message}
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
