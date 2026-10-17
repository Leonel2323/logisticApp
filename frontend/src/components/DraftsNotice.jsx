import { useId, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import DraftList from './DraftList';
import { BookmarkIcon, ChevronDownIcon } from './icons';
import { useOwnDrafts } from '../hooks/useDrafts';
import { useHereAsReturn } from '../hooks/useReturnTo';
import { DRAFT_RESOURCES } from '../utils/drafts';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

// Paramètre d'URL : liste des brouillons dépliée à l'arrivée sur la page de création.
const OPEN_PARAM = 'brouillons';

const countLabel = (count, resource) => {
  const { singular, plural } = DRAFT_RESOURCES[resource];
  return `${count} brouillon${count > 1 ? 's' : ''} de ${count > 1 ? plural : singular}`;
};

/**
 * Page de création : rappel discret des brouillons en attente (replié par défaut), qui
 * n'empêche jamais de commencer une nouvelle saisie. Rien s'il n'y en a pas.
 */
export function DraftsBanner({ resource }) {
  const drafts = useOwnDrafts(resource);
  const location = useLocation();
  const [searchParams] = useSearchParams();
  // Ouvert d'emblée quand on vient du bouton « Brouillons » d'une liste.
  const [open, setOpen] = useState(searchParams.get(OPEN_PARAM) === '1');
  const panelId = useId();
  if (drafts.length === 0) return null;

  // Reprendre puis annuler : retour à la page qui avait ouvert ce formulaire.
  const returnTo = location.state?.returnTo ?? undefined;

  return (
    <section aria-label="Brouillons en attente" className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={panelId}
        className={`flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-4 py-2 text-left text-sm ${FOCUS_RING}`}
      >
        <BookmarkIcon className="h-4 w-4 text-amber-700" />
        <span className="min-w-0 flex-1 text-amber-900">
          <span className="font-medium">{countLabel(drafts.length, resource)}</span> en attente : reprenez-en un ou commencez une nouvelle saisie ci-dessous.
        </span>
        <ChevronDownIcon className={`h-4 w-4 text-amber-700 motion-safe:transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div id={panelId} className="border-t border-amber-200 bg-white px-4 rounded-b-xl">
          <DraftList resource={resource} drafts={drafts} returnTo={returnTo} />
        </div>
      )}
    </section>
  );
}

/**
 * Liste d'un module : lien « Brouillons (n) » vers la page de création, liste dépliée. Rien
 * s'il n'y en a pas. « Annuler » y ramène à la liste telle qu'on l'a quittée.
 */
export function DraftsButton({ resource, className = '' }) {
  const drafts = useOwnDrafts(resource);
  const here = useHereAsReturn();
  if (drafts.length === 0) return null;

  return (
    <Link
      to={`${DRAFT_RESOURCES[resource].newPath}?${OPEN_PARAM}=1`}
      state={{ returnTo: here }}
      aria-label={`Brouillons en attente : ${countLabel(drafts.length, resource)}`}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-900 transition-colors hover:bg-amber-100 ${FOCUS_RING} ${className}`}
    >
      <BookmarkIcon className="h-4 w-4" />
      Brouillons
      <span className="rounded-full bg-amber-200/70 px-1.5 text-xs tabular-nums">{drafts.length}</span>
    </Link>
  );
}
