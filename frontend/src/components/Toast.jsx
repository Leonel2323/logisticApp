import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircleIcon, InfoIcon, XIcon } from './icons';

const TONES = {
  success: { Icon: CheckCircleIcon, box: 'border-emerald-200 bg-white text-slate-800', icon: 'text-emerald-600', bar: 'bg-emerald-500' },
  info: { Icon: InfoIcon, box: 'border-sky-200 bg-white text-slate-800', icon: 'text-sky-600', bar: 'bg-sky-500' },
};

/**
 * Retour bref d'une action réussie, affiché en bas de l'écran et refermé seul. Les erreurs et les
 * avertissements ne passent pas par ici : ils ouvrent une fenêtre (FeedbackDialog).
 *
 * @param {Object} props
 * @param {string} [props.message] - Rien n'est affiché si vide/absent.
 * @param {'success'|'info'} [props.type='success']
 * @param {number} [props.duration=4000] - Délai avant disparition automatique (ms).
 * @param {() => void} props.onDismiss
 */
export default function Toast({ message, type = 'success', duration = 4000, onDismiss }) {
  const { t } = useTranslation('common');

  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(onDismiss, duration);
    return () => clearTimeout(timer);
  }, [message, duration, onDismiss]);

  if (!message) return null;

  const { Icon, box, icon, bar } = TONES[type] ?? TONES.success;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex justify-center px-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:justify-end sm:px-6 sm:pb-6">
      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-auto relative flex w-full max-w-md items-start gap-3 overflow-hidden rounded-xl border py-3 pl-5 pr-2 text-sm shadow-lg ring-1 ring-slate-900/5 transition duration-200 ease-out starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none ${box}`}
      >
        <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${bar}`} />
        <Icon className={`mt-0.5 h-5 w-5 ${icon}`} />
        <p className="min-w-0 flex-1 wrap-break-word py-0.5">{message}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t('feedback.closeNotification')}
          className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          <XIcon className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
