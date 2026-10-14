import { useId } from 'react';
import { Link } from 'react-router-dom';
import { ACTION_TONES } from './actionTones';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

/**
 * Action d'une ligne de tableau sous forme d'icône : lien (`to`) ou bouton (`onClick`).
 * `label` est le nom accessible complet (« Modifier BK0001 »), `title` l'infobulle courte,
 * affichée au survol ET au focus clavier (à gauche de l'icône : la colonne d'actions est la
 * dernière, la place y est toujours libre).
 * `tone` : couleur de l'action (view, edit, assign, danger ; `danger` reste accepté).
 * `disabledReason` : action impossible, expliquée avant l'essai. Le bouton reste focalisable
 * (aria-disabled, pas disabled) pour que la raison soit lue au clavier et au lecteur d'écran.
 */
export default function IconAction({ to, state, onClick, label, title, tone, danger = false, disabledReason, children }) {
  const tipId = useId();
  const tip = disabledReason || title;
  const palette = ACTION_TONES[tone ?? (danger ? 'danger' : 'view')];
  const look = disabledReason
    ? `cursor-not-allowed text-slate-400 ${FOCUS_RING}`
    : `cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${palette.icon}`;
  const className = `inline-flex h-9 w-9 items-center justify-center rounded-lg transition ${look}`;

  let control;
  if (disabledReason) {
    control = (
      <button type="button" aria-disabled="true" aria-label={label} aria-describedby={tipId} className={className}>
        {children}
      </button>
    );
  } else if (to) {
    control = (
      <Link to={to} state={state} aria-label={label} className={className}>
        {children}
      </Link>
    );
  } else {
    control = (
      <button type="button" onClick={onClick} aria-label={label} className={className}>
        {children}
      </button>
    );
  }

  return (
    <span className="group/action relative inline-flex">
      {control}
      {tip && (
        <span
          id={disabledReason ? tipId : undefined}
          role={disabledReason ? 'tooltip' : undefined}
          aria-hidden={disabledReason ? undefined : 'true'}
          className="pointer-events-none absolute right-full top-1/2 z-20 mr-1.5 -translate-y-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover/action:opacity-100 group-focus-within/action:opacity-100 motion-reduce:transition-none"
        >
          {tip}
        </span>
      )}
    </span>
  );
}
