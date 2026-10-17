import { useState } from 'react';
import { Link } from 'react-router-dom';
import ConfirmDialog from './ConfirmDialog';
import { FilePenIcon, TrashIcon } from './icons';
import { useDeleteDraft } from '../hooks/useDrafts';
import { useToast } from '../context/ToastContext';
import { DRAFT_PARAM, DRAFT_RESOURCES } from '../utils/drafts';
import { formatDateTime } from '../utils/date';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-1';

/**
 * Brouillons d'un formulaire de création : reprendre (ouvre le formulaire pré-rempli) ou
 * supprimer (après confirmation). `returnTo` : page où revenir si l'on annule la reprise.
 *
 * @param {Object} props
 * @param {keyof typeof DRAFT_RESOURCES} props.resource
 * @param {{ id: number, label: string, updated_at: string }[]} props.drafts
 * @param {{ to: string, state: Object|null }} [props.returnTo]
 * @param {() => void} [props.onResume] - Ex. fermer la fenêtre qui affiche la liste.
 */
export default function DraftList({ resource, drafts, returnTo, onResume }) {
  const { newPath, singular } = DRAFT_RESOURCES[resource];
  const deleteDraft = useDeleteDraft();
  const { showToast } = useToast();
  const [target, setTarget] = useState(null);

  function confirmDelete() {
    deleteDraft.mutate(target.id, {
      onSuccess: () => {
        showToast(`Brouillon « ${target.label} » supprimé.`);
        setTarget(null);
      },
    });
  }

  return (
    <>
      <ul className="divide-y divide-slate-100">
        {drafts.map((draft) => (
          <li key={draft.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="break-words text-sm font-medium text-slate-900">{draft.label}</p>
              <p className="text-xs tabular-nums text-slate-500">Enregistré le {formatDateTime(draft.updated_at)}</p>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex">
              <Link
                to={`${newPath}?${DRAFT_PARAM}=${draft.id}`}
                state={returnTo ? { returnTo } : undefined}
                onClick={onResume}
                aria-label={`Reprendre le brouillon « ${draft.label} »`}
                className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 text-sm font-medium text-white shadow-sm transition-colors hover:bg-slate-800 sm:min-h-9 ${FOCUS_RING}`}
              >
                <FilePenIcon className="h-4 w-4" />
                Reprendre
              </Link>
              <button
                type="button"
                onClick={() => {
                  deleteDraft.reset();
                  setTarget(draft);
                }}
                aria-label={`Supprimer le brouillon « ${draft.label} »`}
                className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-red-200 bg-white px-3 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 sm:min-h-9 ${FOCUS_RING}`}
              >
                <TrashIcon className="h-4 w-4" />
                Supprimer
              </button>
            </div>
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={Boolean(target)}
        title="Supprimer ce brouillon ?"
        message={target ? `La saisie « ${target.label} » sera définitivement perdue. Aucun ${singular} n’a été créé à partir de ce brouillon.` : ''}
        confirmLabel="Supprimer"
        loading={deleteDraft.isPending}
        error={deleteDraft.error?.message ?? null}
        onConfirm={confirmDelete}
        onCancel={() => setTarget(null)}
      />
    </>
  );
}
