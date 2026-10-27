import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { FEEDBACK_VARIANTS, FeedbackIcon } from './FeedbackDialog';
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
 * @param {string} [props.confirmLabel] - par défaut « Confirmer », dans la langue de l'interface
 * @param {string} [props.cancelLabel] - par défaut « Annuler »
 * @param {string} [props.loadingLabel] - Libellé du bouton pendant l'action ; par défaut « Suppression... ».
 * @param {'danger'|'warning'|'info'|'success'} [props.tone='danger'] - icône et couleur du bouton de confirmation :
 *   rouge pour une suppression, ambre pour un abandon ou une perte, vert pour une validation, neutre pour une information
 * @param {boolean} [props.loading=false]
 * @param {string} [props.error] - Message d'erreur à afficher (ex: suite à l'échec de l'action confirmée).
 * @param {() => void} props.onConfirm
 * @param {() => void} props.onCancel
 */
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  loadingLabel,
  tone = 'danger',
  loading = false,
  error,
  onConfirm,
  onCancel,
}) {
  const { t } = useTranslation('common');
  const cancelButtonRef = useRef(null);
  const kind = FEEDBACK_VARIANTS[tone] ? tone : 'danger';

  return (
    <Modal
      open={open}
      title={title}
      description={message}
      onClose={onCancel}
      busy={loading}
      initialFocusRef={cancelButtonRef}
      icon={<FeedbackIcon variant={kind} />}
    >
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
          {cancelLabel ?? t('list.cancel')}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={`min-h-11 cursor-pointer rounded-lg px-4 py-2 text-sm font-medium text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60 ${FEEDBACK_VARIANTS[kind].button}`}
        >
          {loading ? (loadingLabel ?? t('list.deleting')) : (confirmLabel ?? t('list.confirm'))}
        </button>
      </div>
    </Modal>
  );
}
