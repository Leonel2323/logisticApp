import { useTranslation } from 'react-i18next';
import { evaluatePassword, MAX_PASSWORD_BYTES } from '../utils/passwordStrength';
import { CheckIcon, DotIcon } from './icons';

// Couleur ET texte : le niveau n'est jamais porté par la couleur seule.
const BAR = ['bg-slate-200', 'bg-red-500', 'bg-amber-500', 'bg-emerald-500', 'bg-emerald-600'];
const TEXT = ['text-slate-500', 'text-red-700', 'text-amber-800', 'text-emerald-700', 'text-emerald-800'];

/**
 * Indicateur de robustesse d'un nouveau mot de passe : niveau en toutes lettres (annoncé
 * poliment aux lecteurs d'écran) et critères avec leur état.
 * @param {{ id: string, password: string }} props - `id` à passer en `hintId` au champ
 */
export default function PasswordStrength({ id, password }) {
  const { t } = useTranslation('auth');
  const { score, label, checks, tooLong } = evaluatePassword(password);

  return (
    <div id={id} className="flex flex-col gap-2">
      <div className="grid grid-cols-4 gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((level) => (
          <span
            key={level}
            className={`h-1.5 rounded-full transition-colors duration-200 motion-reduce:transition-none ${
              score >= level ? BAR[score] : 'bg-slate-200'
            }`}
          />
        ))}
      </div>
      <p role="status" aria-live="polite" className={`min-h-5 text-xs font-medium ${TEXT[score]}`}>
        {password ? t('password.strength', { level: label }) : ''}
      </p>
      <ul className="grid gap-1 text-xs sm:grid-cols-2">
        {checks.map((check) => (
          <li key={check.id} className={`flex items-center gap-1.5 ${check.ok ? 'text-emerald-700' : 'text-slate-500'}`}>
            {check.ok ? <CheckIcon className="h-3.5 w-3.5" /> : <DotIcon className="h-3.5 w-3.5" />}
            <span>
              {check.label}
              <span className="sr-only">{check.ok ? t('password.met') : t('password.unmet')}</span>
            </span>
          </li>
        ))}
      </ul>
      {tooLong && (
        <p className="text-xs font-medium text-red-700">{t('password.tooLong', { count: MAX_PASSWORD_BYTES })}</p>
      )}
    </div>
  );
}
