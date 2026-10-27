import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertIcon, LogOutIcon } from './icons';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${FOCUS_RING}`;

/**
 * Serveur injoignable au démarrage (redémarrage de l'API, coupure réseau) : la session
 * est gardée, on propose de réessayer plutôt que de déconnecter.
 * @param {{ onRetry: () => Promise<void>|void, onLogout: () => void }} props
 */
export default function SessionUnavailable({ onRetry, onLogout }) {
  const { t } = useTranslation('common');
  const [retrying, setRetrying] = useState(false);

  async function retry() {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200" aria-hidden="true">
          <AlertIcon className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-lg font-semibold text-slate-900">{t('sessionUnavailable.title')}</h1>
        <p className="mt-2 text-sm text-slate-600">{t('sessionUnavailable.text')}</p>
        <p className="sr-only" aria-live="polite">
          {retrying ? t('sessionUnavailable.retrying') : ''}
        </p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
          <button type="button" onClick={onLogout} className={`${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
            <LogOutIcon className="h-4 w-4" />
            {t('sessionUnavailable.logout')}
          </button>
          <button
            type="button"
            onClick={retry}
            disabled={retrying}
            className={`${BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-70`}
          >
            {retrying && <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white motion-safe:animate-spin" aria-hidden="true" />}
            {retrying ? t('sessionUnavailable.retryingShort') : t('sessionUnavailable.retry')}
          </button>
        </div>
      </div>
    </main>
  );
}
