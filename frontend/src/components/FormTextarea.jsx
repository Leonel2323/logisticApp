/**
 * Textarea de formulaire générique, intégrée à react-hook-form.
 *
 * @param {Object} props
 * @param {string} props.label
 * @param {string} props.name
 * @param {Function} props.register - `register` de react-hook-form
 * @param {Object} [props.error] - `formState.errors[name]` (objet avec `.message`)
 * @param {number} [props.rows=3]
 * @param {string} [props.placeholder]
 * @param {Object} [props.rules] - Règles de validation RHF (maxLength/...).
 * @param {import('react').ReactNode} [props.hint] - Aide affichée sous le champ (masquée par l'erreur).
 * @param {string} [props.autoComplete] - Aide au remplissage du navigateur (ex. "street-address").
 * @param {number} [props.maxLength] - Longueur maximale saisissable.
 */
export default function FormTextarea({ label, name, register, error, rows = 3, placeholder, rules, hint, autoComplete, maxLength }) {
  const errorId = `${name}-error`;
  const hintId = `${name}-hint`;
  const validationRules = rules ?? {};

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="text-sm font-medium text-slate-700">
        {label}
      </label>
      <textarea
        id={name}
        rows={rows}
        placeholder={placeholder}
        autoComplete={autoComplete}
        maxLength={maxLength}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : hint ? hintId : undefined}
        className={`rounded border px-3 py-2 text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${
          error ? 'border-red-400' : 'border-slate-300'
        }`}
        {...register(name, validationRules)}
      />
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
