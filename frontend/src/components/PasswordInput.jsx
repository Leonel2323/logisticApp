import { forwardRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EyeIcon, EyeOffIcon } from './icons';

/**
 * Champ mot de passe : bouton afficher/masquer, collage et gestionnaires de mots de
 * passe autorisés (WCAG 2.2, authentification accessible), erreur et aide reliées au
 * champ (aria-describedby). Compatible react-hook-form (`{...register('x')}`).
 *
 * @param {Object} props
 * @param {string} props.id
 * @param {string} props.label
 * @param {string} [props.error]
 * @param {string} [props.hint]
 * @param {string} [props.hintId] - id d'une aide rendue ailleurs (ex. indicateur de robustesse)
 * @param {string} [props.autoComplete='current-password']
 * @param {boolean} [props.defaultVisible=false] - affiché en clair à l'ouverture (mot de passe à transmettre)
 */
const PasswordInput = forwardRef(function PasswordInput(
  { id, label, error, hint, hintId, autoComplete = 'current-password', defaultVisible = false, ...inputProps },
  ref
) {
  const { t } = useTranslation('auth');
  const [visible, setVisible] = useState(defaultVisible);
  const errorId = `${id}-erreur`;
  const ownHintId = `${id}-aide`;
  const describedBy = [error && errorId, hint && ownHintId, hintId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="relative">
        <input
          {...inputProps}
          ref={ref}
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`min-h-11 w-full rounded-lg border bg-white py-2 pl-3 pr-12 text-base text-slate-900 shadow-sm transition-colors duration-150 placeholder:text-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:text-sm ${
            error ? 'border-red-400 focus-visible:ring-red-300' : 'border-slate-300 hover:border-slate-400'
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? t('password.hide') : t('password.show')}
          aria-pressed={visible}
          aria-controls={id}
          className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-r-lg text-slate-500 transition-colors duration-150 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400"
        >
          {visible ? <EyeOffIcon /> : <EyeIcon />}
        </button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {hint && (
        <p id={ownHintId} className="text-xs text-slate-500">
          {hint}
        </p>
      )}
    </div>
  );
});

export default PasswordInput;
