import { useTranslation } from 'react-i18next';
import { setLanguage } from '../i18n';
import { LANGUAGES } from '../i18n/languages';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500';

/**
 * Choix de la langue avant la connexion (page de connexion, changement de mot de passe obligatoire) :
 * il ne touche qu'à cet appareil. Une fois connecté, la langue est celle du compte (profil).
 * Chaque bouton porte le nom de sa langue dans cette langue (`lang`) : un lecteur d'écran le prononce bien.
 */
export default function LanguageSwitch() {
  const { t, i18n } = useTranslation('common');
  const current = i18n.resolvedLanguage ?? i18n.language;

  return (
    <div role="group" aria-label={t('language.group')} className="inline-flex gap-1 rounded-lg bg-slate-200/70 p-1">
      {LANGUAGES.map(({ code, label, short }) => {
        const active = current === code;
        return (
          <button
            key={code}
            type="button"
            lang={code}
            aria-label={label}
            aria-pressed={active}
            onClick={() => setLanguage(code)}
            className={`inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md px-3 text-sm font-semibold transition-colors duration-150 ${FOCUS_RING} ${
              active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {short}
          </button>
        );
      })}
    </div>
  );
}
