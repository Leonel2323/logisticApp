import { useId, useState } from 'react';
import { CalendarIcon, ChevronDownIcon } from '../icons';
import { FOCUS_RING } from './Panel';

const TONES = {
  red: 'bg-red-50 text-red-700 ring-red-600/20',
  teal: 'bg-teal-50 text-teal-700 ring-teal-600/20',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/20',
};

// Zones repliées par l'utilisateur : choix mémorisé sur cet appareil (simple confort d'affichage).
const CLOSED_KEY = 'sobro:dashboard-closed-zones';

function readClosed() {
  try {
    const stored = JSON.parse(window.localStorage.getItem(CLOSED_KEY));
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

function writeClosed(id, closed) {
  try {
    const others = readClosed().filter((key) => key !== id);
    window.localStorage.setItem(CLOSED_KEY, JSON.stringify(closed ? [...others, id] : others));
  } catch {
    // Stockage refusé : le choix vaut pour la page en cours seulement.
  }
}

/**
 * Espace métier du tableau de bord (priorités, opérations, facturation) : titre (h2), ce qu'on y
 * trouve, et la période qui gouverne ses chiffres, rappelée pour qu'aucun bloc ne soit lu hors de
 * son contexte. Le titre est un bouton déroulant : la zone se replie (en-tête et période restent
 * visibles) et le choix est retenu. Les panneaux de la zone portent des h3.
 * @param {{ id: string, title: string, description: string, icon: import('react').ReactNode, tone: keyof TONES,
 *   period?: string, periodLabel?: string, children: import('react').ReactNode }} props
 */
export default function Zone({ id, title, description, icon, tone, period, periodLabel, children }) {
  const titleId = useId();
  const contentId = useId();
  const [open, setOpen] = useState(() => !readClosed().includes(id));

  const toggle = () => {
    writeClosed(id, open);
    setOpen(!open);
  };

  return (
    <section aria-labelledby={titleId} className="flex min-w-0 scroll-mt-6 flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-slate-200 pb-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ring-1 ring-inset ${TONES[tone]}`} aria-hidden="true">
            {icon}
          </span>
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold tracking-tight text-balance text-slate-900">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={contentId}
                onClick={toggle}
                className={`group -mx-1 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-1 text-left hover:text-slate-700 ${FOCUS_RING}`}
              >
                {title}
                <ChevronDownIcon
                  className={`h-5 w-5 shrink-0 text-slate-500 group-hover:text-slate-700 motion-safe:transition-transform ${open ? '' : '-rotate-90'}`}
                />
              </button>
            </h2>
            <p className="-mt-1 text-sm text-pretty text-slate-600">{description}</p>
          </div>
        </div>
        {period && (
          <p className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
            <CalendarIcon className="h-3.5 w-3.5" />
            <span className="sr-only">{periodLabel} : </span>
            <span>{period}</span>
          </p>
        )}
      </header>
      <div id={contentId} hidden={!open} className="flex min-w-0 flex-col gap-4">
        {children}
      </div>
    </section>
  );
}
