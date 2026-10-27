import { useTranslation } from 'react-i18next';
import LanguageSwitch from '../LanguageSwitch';

/**
 * Cadre des pages publiques d'un bon de sortie (lien de partage, vérification du QR) : sans menu ni compte,
 * pensé pour un téléphone — le chauffeur ouvre le lien reçu par message. Le choix de la langue reste à portée.
 */
export default function PublicShell({ children }) {
  const { t } = useTranslation('exits');
  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <p className="text-base font-semibold tracking-tight text-slate-900">{t('public.brand')}</p>
          <LanguageSwitch />
        </div>
      </header>
      <main id="main" className="mx-auto max-w-3xl px-4 py-6 sm:py-8">
        {children}
      </main>
      <footer className="mx-auto max-w-3xl px-4 pb-8 text-center text-xs text-slate-500">{t('public.footer')}</footer>
    </div>
  );
}

/** Message plein cadre (lien invalide, serveur injoignable, bon introuvable). */
export function PublicMessage({ tone = 'neutral', title, text, action }) {
  const tones = {
    neutral: 'border-slate-200 bg-white',
    danger: 'border-red-200 bg-red-50',
  };
  return (
    <div role="alert" className={`rounded-2xl border p-6 text-center shadow-sm sm:p-8 ${tones[tone]}`}>
      <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-slate-700">{text}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}
