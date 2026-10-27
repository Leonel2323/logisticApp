import { useRef } from 'react';
import Modal from '../Modal';
import { PRIMARY, SECONDARY } from './styles';

/**
 * Confirmation d'une étape du cycle de vie qui n'a rien de destructif (retour sur le parc, marquer traité) :
 * bouton principal slate-900, focus sur la confirmation, refus du serveur affiché sur place.
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {string} props.title
 * @param {string} props.description
 * @param {string} props.confirmLabel
 * @param {string} props.loadingLabel
 * @param {string} props.cancelLabel
 * @param {boolean} [props.loading=false]
 * @param {string|null} [props.error]
 * @param {() => void} props.onConfirm
 * @param {() => void} props.onCancel
 */
export default function ConfirmStepDialog({ open, title, description, confirmLabel, loadingLabel, cancelLabel, loading = false, error, onConfirm, onCancel }) {
  const confirmRef = useRef(null);
  return (
    <Modal open={open} title={title} description={description} onClose={onCancel} busy={loading} initialFocusRef={confirmRef}>
      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-inset ring-red-200">
          {error}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <button type="button" onClick={onCancel} disabled={loading} className={SECONDARY}>
          {cancelLabel}
        </button>
        <button ref={confirmRef} type="button" onClick={onConfirm} disabled={loading} className={PRIMARY}>
          {loading ? loadingLabel : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
