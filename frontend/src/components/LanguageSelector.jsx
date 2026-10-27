import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckIcon } from './icons';
import { useAuth } from '../context/AuthContext';
import { useUpdateLanguage } from '../hooks/useAccount';
import { LANGUAGES } from '../i18n/languages';

/**
 * Langue du compte (Mon profil) : français ou anglais. Elle est enregistrée sur le compte, donc la même sur
 * tous les appareils, et décide aussi des messages du serveur. Le changement est immédiat (pas de bouton
 * « Enregistrer ») ; si le serveur le refuse, la langue ne change pas et le message s'affiche ici.
 */
export default function LanguageSelector() {
  const { t } = useTranslation('profile');
  const { user } = useAuth();
  const update = useUpdateLanguage();
  const ids = useId();
  const [error, setError] = useState(null);
  const current = user?.language ?? 'fr';

  async function choose(code) {
    if (code === current || update.isPending) return;
    setError(null);
    try {
      await update.mutateAsync(code);
    } catch (err) {
      setError(err?.message || t('language.error'));
    }
  }

  return (
    <fieldset aria-describedby={`${ids}-aide`} disabled={update.isPending} className="min-w-0">
      <legend className="text-sm font-medium text-slate-700">{t('language.title')}</legend>
      <p id={`${ids}-aide`} className="mt-1 text-xs text-slate-500">
        {t('language.hint')}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {LANGUAGES.map(({ code, label }) => {
          const checked = current === code;
          return (
            <label
              key={code}
              lang={code}
              className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors duration-150 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-slate-400 has-[:focus-visible]:ring-offset-1 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 ${
                checked ? 'border-slate-900 bg-slate-50 text-slate-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name={`${ids}-langue`}
                value={code}
                checked={checked}
                onChange={() => choose(code)}
                className="sr-only"
              />
              <span>{label}</span>
              {checked && <CheckIcon className="h-4 w-4 shrink-0" />}
            </label>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
          {error}
        </p>
      )}
    </fieldset>
  );
}
