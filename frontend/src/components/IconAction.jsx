import { Link } from 'react-router-dom';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

/**
 * Action d'une ligne de tableau sous forme d'icône : lien (`to`) ou bouton
 * (`onClick`). `label` est le nom accessible complet (« Modifier BK0001 »),
 * `title` l'infobulle courte.
 */
export default function IconAction({ to, state, onClick, label, title, danger = false, children }) {
  const className = `inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg transition ${
    danger
      ? 'text-slate-500 hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400'
      : `text-slate-500 hover:bg-slate-100 hover:text-slate-900 ${FOCUS_RING}`
  }`;
  return to ? (
    <Link to={to} state={state} aria-label={label} title={title} className={className}>
      {children}
    </Link>
  ) : (
    <button type="button" onClick={onClick} aria-label={label} title={title} className={className}>
      {children}
    </button>
  );
}
