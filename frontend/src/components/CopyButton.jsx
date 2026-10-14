import { useEffect, useRef, useState } from 'react';
import { CheckIcon, CopyIcon } from './icons';

/**
 * Copie un texte dans le presse-papiers, avec confirmation annoncée aux lecteurs d'écran.
 * Si le navigateur refuse l'accès au presse-papiers, le texte est sélectionné pour une
 * copie manuelle (Ctrl+C).
 * `compact` : icône seule (en-tête de fiche) ; `label` devient son nom accessible et
 * la confirmation n'est annoncée qu'aux lecteurs d'écran.
 * @param {{ text: string, label: string, selectTargetId?: string, compact?: boolean }} props
 */
export default function CopyButton({ text, label, selectTargetId, compact = false }) {
  const [status, setStatus] = useState(null);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
      setStatus('Copié dans le presse-papiers.');
    } catch {
      const target = selectTargetId ? document.getElementById(selectTargetId) : null;
      if (target?.select) {
        target.select();
        setStatus('Copie automatique impossible : le texte est sélectionné, utilisez Ctrl+C.');
      } else {
        setStatus('Copie automatique impossible : copiez le texte à la main.');
      }
    }
    timer.current = setTimeout(() => setStatus(null), 4000);
  }

  const copied = status?.startsWith('Copié');

  if (compact) {
    return (
      <span className="inline-flex">
        <button
          type="button"
          onClick={copy}
          aria-label={label}
          title="Copier"
          className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:h-9 sm:w-9"
        >
          {copied ? <CheckIcon className="h-4 w-4 text-emerald-600" /> : <CopyIcon className="h-4 w-4" />}
        </button>
        <span role="status" aria-live="polite" className="sr-only">
          {status}
        </span>
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={copy}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium text-slate-700 ring-1 ring-slate-300 transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
      >
        {copied ? <CheckIcon className="h-4 w-4 text-emerald-600" /> : <CopyIcon className="h-4 w-4" />}
        {label}
      </button>
      <p role="status" aria-live="polite" className="min-h-4 text-xs text-slate-500">
        {status}
      </p>
    </div>
  );
}
