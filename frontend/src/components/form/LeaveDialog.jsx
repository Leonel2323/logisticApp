import { useRef } from 'react';
import Modal from '../Modal';
import { BookmarkIcon, TrashIcon } from '../icons';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1';
const BUTTON = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`;

/**
 * Quitter une saisie de création : trois choix explicites, chacun disant ce que deviennent les
 * données. Le focus s'ouvre sur « Continuer la saisie » : un Entrée réflexe ne perd rien.
 * Pendant l'enregistrement du brouillon, la fenêtre ne se ferme pas ; en cas d'échec, elle
 * reste ouverte avec le message, et la saisie est intacte.
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {string} props.subject - « ce booking », « ce conteneur »…
 * @param {boolean} props.resumed - Saisie reprise d'un brouillon déjà enregistré.
 * @param {boolean} props.saving
 * @param {string|null} props.error
 * @param {() => void} props.onContinue
 * @param {() => void} props.onKeepForLater
 * @param {() => void} props.onAbandon
 */
export default function LeaveDialog({ open, subject, resumed, saving, error, onContinue, onKeepForLater, onAbandon }) {
  const continueRef = useRef(null);
  const abandonText = resumed
    ? 'les modifications faites depuis le dernier enregistrement sont perdues ; le brouillon reste disponible.'
    : `les informations saisies pour ${subject} sont définitivement perdues.`;

  return (
    <Modal
      open={open}
      title="Quitter la saisie ?"
      description="Vos modifications ne sont pas encore enregistrées. Que voulez-vous en faire ?"
      onClose={onContinue}
      busy={saving}
      initialFocusRef={continueRef}
    >
      <ul className="mb-5 space-y-2 text-sm text-slate-600">
        <li className="flex gap-2.5">
          <BookmarkIcon className="mt-0.5 h-4 w-4 text-slate-500" />
          <span>
            <strong className="font-medium text-slate-900">Continuer plus tard</strong> : la saisie est enregistrée dans vos brouillons, même après
            une déconnexion.
          </span>
        </li>
        <li className="flex gap-2.5">
          <TrashIcon className="mt-0.5 h-4 w-4 text-red-600" />
          <span>
            <strong className="font-medium text-slate-900">Abandonner</strong> : {abandonText}
          </span>
        </li>
      </ul>

      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-inset ring-red-200">
          {error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <button
          type="button"
          onClick={onAbandon}
          disabled={saving}
          className={`${BUTTON} border border-red-200 bg-white text-red-700 hover:bg-red-50 focus-visible:ring-red-400 sm:mr-auto`}
        >
          <TrashIcon className="h-4 w-4" />
          Abandonner
        </button>
        <button
          ref={continueRef}
          type="button"
          onClick={onContinue}
          disabled={saving}
          className={`${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 focus-visible:ring-slate-400`}
        >
          Continuer la saisie
        </button>
        <button
          type="button"
          onClick={onKeepForLater}
          disabled={saving}
          className={`${BUTTON} bg-slate-900 text-white shadow-sm hover:bg-slate-800 active:bg-slate-950 focus-visible:ring-slate-400`}
        >
          {saving ? (
            <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <BookmarkIcon className="h-4 w-4" />
          )}
          {saving ? 'Enregistrement…' : 'Continuer plus tard'}
        </button>
      </div>
    </Modal>
  );
}
