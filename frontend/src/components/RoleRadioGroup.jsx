import { forwardRef, useId } from 'react';
import { roleLabel } from '../utils/access';

// Une phrase par rôle, pour choisir en connaissance de cause (cf. CLAUDE.md, « Rôles »).
export const ROLE_DESCRIPTIONS = {
  admin: 'Gère tout, y compris les comptes et les droits.',
  supervisor: 'Pilote l’exploitation : crée et modifie, ne supprime pas.',
  operator: 'Saisit et traite les conteneurs, prépare les dossiers de facturation.',
  viewer: 'Consulte et exporte, ne modifie rien (comptable, auditeur, partenaire).',
};
const ORDER = ['admin', 'supervisor', 'operator', 'viewer'];

/**
 * Choix du rôle en cartes radio (flèches du clavier natives), chacune avec sa description.
 * Compatible react-hook-form : `{...register('role')}` est appliqué à chaque bouton radio.
 *
 * @param {Object} props
 * @param {string} [props.error]
 * @param {boolean} [props.disabled]
 * @param {string} [props.hint] - ex. pourquoi le choix est bloqué
 * @param {string} props.value - rôle sélectionné (pour le style)
 */
const RoleRadioGroup = forwardRef(function RoleRadioGroup({ error, disabled = false, hint, value, ...radioProps }, ref) {
  const ids = useId();
  const labelId = `${ids}-libelle`;
  const errorId = `${ids}-erreur`;
  const hintId = `${ids}-aide`;

  return (
    <div className="flex flex-col gap-2">
      <p id={labelId} className="text-sm font-medium text-slate-700">
        Rôle
      </p>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-describedby={[error && errorId, hint && hintId].filter(Boolean).join(' ') || undefined}
        aria-invalid={error ? true : undefined}
        className="grid gap-2 sm:grid-cols-2"
      >
        {ORDER.map((role) => {
          const inputId = `${ids}-${role}`;
          const descriptionId = `${inputId}-description`;
          const selected = value === role;
          return (
            <label
              key={role}
              htmlFor={inputId}
              className={`flex min-h-11 gap-3 rounded-xl p-3 ring-1 transition-colors duration-150 has-focus-visible:ring-2 has-focus-visible:ring-slate-500 ${
                disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-slate-50'
              } ${selected ? 'bg-slate-50 ring-slate-900' : 'ring-slate-200'}`}
            >
              <input
                {...radioProps}
                ref={ref}
                id={inputId}
                type="radio"
                value={role}
                disabled={disabled}
                aria-describedby={descriptionId}
                className="mt-0.5 h-4 w-4 shrink-0 accent-slate-900 focus:outline-none"
              />
              <span className="flex flex-col">
                <span className="text-sm font-medium text-slate-900">{roleLabel(role)}</span>
                <span id={descriptionId} className="text-xs text-slate-500">
                  {ROLE_DESCRIPTIONS[role]}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {hint && (
        <p id={hintId} className="text-xs text-slate-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
});

export default RoleRadioGroup;
