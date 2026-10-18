import { useRef } from 'react';
import Modal from './Modal';

/**
 * Modal de confirmation d'une action destructive, générique et réutilisable.
 * Repose sur Modal : piège du focus, Échap, focus rendu à l'élément d'origine.
 * Le focus s'ouvre sur « Annuler » : un Entrée réflexe ne détruit jamais rien.
 * Pendant l'action (`loading`), la fenêtre ne peut pas être fermée.
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {string} props.title
 * @param {string} props.message
 * @param {string} [props.confirmLabel='Confirmer']
 * @param {string} [props.cancelLabel='Annuler']
 * @param {string} [props.loadingLabel='Suppression...'] - Libellé du bouton pendant l'action.
 * @param {boolean} [props.loading=false]
 * @param {string} [props.error] - Message d'erreur à afficher (ex: suite à l'échec de l'action confirmée).
 * @param {() => void} props.onConfirm
 * @param {() => void} props.onCancel
 */
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  loadingLabel = 'Suppression...',
  loading = false,
  error,
  onConfirm,
  onCancel,
}) {
  const cancelButtonRef = useRef(null);

  return (
    <Modal open={open} title={title} description={message} onClose={onCancel} busy={loading} initialFocusRef={cancelButtonRef}>
      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-inset ring-red-200">
          {error}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <button
          ref={cancelButtonRef}
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="min-h-11 cursor-pointer rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className="min-h-11 cursor-pointer rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? loadingLabel : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
