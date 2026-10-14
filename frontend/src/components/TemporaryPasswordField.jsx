import { forwardRef, useId } from 'react';
import { SparklesIcon } from './icons';
import PasswordInput from './PasswordInput';
import PasswordStrength from './PasswordStrength';

/**
 * Mot de passe temporaire saisi ou généré par l'admin (affiché en clair : il doit le
 * transmettre). Le titulaire devra le changer à sa première connexion.
 *
 * @param {Object} props
 * @param {string} props.value - valeur courante (indicateur de robustesse)
 * @param {() => void} props.onGenerate
 * @param {string} [props.error]
 */
const TemporaryPasswordField = forwardRef(function TemporaryPasswordField({ value, onGenerate, error, ...inputProps }, ref) {
  const ids = useId();
  const strengthId = `${ids}-robustesse`;

  return (
    <div className="flex flex-col gap-3">
      <PasswordInput
        {...inputProps}
        ref={ref}
        id={`${ids}-mdp`}
        label="Mot de passe temporaire"
        autoComplete="new-password"
        defaultVisible
        hintId={strengthId}
        error={error}
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <button
          type="button"
          onClick={onGenerate}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-700 ring-1 ring-slate-300 transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          <SparklesIcon className="h-4 w-4" />
          Générer
        </button>
        <div className="min-w-0 flex-1">
          <PasswordStrength id={strengthId} password={value} />
        </div>
      </div>
    </div>
  );
});

export default TemporaryPasswordField;
