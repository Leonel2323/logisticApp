import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertIcon, RefreshIcon } from '../icons';

export const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2';
// Lien vers un enregistrement : cible de 24 px de haut au moins (WCAG 2.5.8), même en text-sm.
export const LINK = `inline-block py-0.5 rounded font-medium text-slate-900 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-500 ${FOCUS_RING}`;

/**
 * Bloc d'une zone du tableau de bord : titre (h3, sous le h2 de sa zone), description de ce qui est
 * mesuré, action à droite.
 * @param {{ title: string, description?: string, action?: import('react').ReactNode, children: import('react').ReactNode, className?: string }} props
 */
export default function Panel({ title, description, action, children, className = '' }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={`flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white shadow-sm ${className}`}>
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-slate-100 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h3 id={titleId} className="text-base font-semibold text-slate-900">
            {title}
          </h3>
          {description && <p className="mt-0.5 text-sm text-pretty text-slate-500">{description}</p>}
        </div>
        {action}
      </header>
      <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-5">{children}</div>
    </section>
  );
}

/** Lignes de squelette : la place est réservée, jamais un faux zéro. */
export function SkeletonRows({ rows = 3, className = '' }) {
  return (
    <div className={`space-y-3 ${className}`} aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="h-10 rounded-lg bg-slate-100 motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

/**
 * Bloc qui n'a pas pu être lu (requête en échec, ou bloc signalé indisponible par le serveur) :
 * le message dit quoi faire, le reste du tableau de bord reste utilisable.
 */
export function PanelUnavailable({ message, onRetry, retrying = false }) {
  const { t } = useTranslation('dashboard');
  return (
    <div role="alert" className="flex flex-1 flex-col items-start justify-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="flex items-start gap-2">
        <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{message ?? t('states.unavailable')}</span>
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className={`inline-flex min-h-11 items-center gap-2 rounded-lg border border-amber-300 bg-white px-3 text-sm font-medium text-amber-900 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`}
        >
          <RefreshIcon className={`h-4 w-4 ${retrying ? 'motion-safe:animate-spin' : ''}`} />
          {t('states.retry')}
        </button>
      )}
    </div>
  );
}
