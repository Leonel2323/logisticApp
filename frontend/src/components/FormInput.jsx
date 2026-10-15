/**
 * Champ de formulaire texte générique, intégré à react-hook-form.
 *
 * @param {Object} props
 * @param {string} props.label
 * @param {string} props.name
 * @param {Function} props.register - `register` de react-hook-form
 * @param {Object} [props.error] - `formState.errors[name]` (objet avec `.message`)
 * @param {string} [props.type='text']
 * @param {string} [props.placeholder]
 * @param {boolean} [props.required=false]
 * @param {Object} [props.rules] - Règles de validation RHF (pattern/minLength/...).
 *   Si omis, `required` seul génère une règle `required` basique.
 * @param {import('react').ReactNode} [props.hint] - Aide affichée sous le champ (masquée par l'erreur).
 * @param {string} [props.autoComplete] - Aide au remplissage du navigateur (ex. "email", "tel").
 * @param {string} [props.inputMode] - Clavier mobile adapté (ex. "tel", "email").
 * @param {number} [props.maxLength] - Longueur maximale saisissable.
 * @param {boolean} [props.autoFocus] - Focus à l'ouverture (premier champ d'une page de formulaire).
 * @param {string} [props.autoCapitalize] - Clavier mobile en majuscules (ex. "characters" pour un code).
 * @param {boolean} [props.spellCheck] - false pour un code ou un numéro (pas de correcteur).
 * @param {string} [props.inputClassName] - Classes ajoutées au champ (ex. chasse fixe d'un numéro).
 * @param {string} [props.min] - Borne basse (ex. jour minimal d'un champ date).
 * @param {string} [props.max] - Borne haute (ex. aujourd'hui pour une date passée).
 * @param {string} [props.list] - id d'un <datalist> de suggestions (saisie libre conservée).
 */
export default function FormInput({
  label,
  name,
  register,
  error,
  type = 'text',
  placeholder,
  required = false,
  rules,
  hint,
  autoComplete,
  inputMode,
  maxLength,
  autoFocus = false,
  autoCapitalize,
  spellCheck,
  inputClassName = '',
  min,
  max,
  list,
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
      <input
        id={name}
        type={type}
        placeholder={placeholder}
        autoComplete={autoComplete}
        inputMode={inputMode}
        maxLength={maxLength}
        // eslint-disable-next-line jsx-a11y/no-autofocus -- premier champ d'une page dédiée à la saisie
        autoFocus={autoFocus}
        autoCapitalize={autoCapitalize}
        spellCheck={spellCheck}
        min={min}
        max={max}
        list={list}
        aria-required={required || undefined}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : hint ? hintId : undefined}
        className={`min-h-11 rounded border px-3 py-2 text-base sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${
          error ? 'border-red-400' : 'border-slate-300'
        } ${inputClassName}`}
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
