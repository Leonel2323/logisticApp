import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Modal from './Modal';

const MIN_LENGTH = 3;
const MAX_LENGTH = 500;

/**
 * Confirmation qui exige un motif (ex. annuler un traitement), dans la modale commune :
 * erreur sous le champ, compteur de caractères, refus du serveur affiché sur place.
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {string} props.title
 * @param {string} props.description
 * @param {string} props.label - libellé du champ motif
 * @param {string} props.confirmLabel
 * @param {number} [props.minLength=3] - longueur minimale du motif (même règle que le serveur)
 * @param {boolean} [props.loading=false]
 * @param {string|null} [props.error] - refus du serveur
 * @param {(reason: string) => void} props.onConfirm - reçoit le motif sans espaces superflus
 * @param {() => void} props.onCancel
 */
export default function ReasonDialog({ open, title, description, label, confirmLabel, minLength = MIN_LENGTH, loading = false, error, onConfirm, onCancel }) {
  const { t } = useTranslation('common');
  const ids = useId();
  const fieldId = `${ids}-motif`;
  const fieldErrorId = `${ids}-erreur`;
  const counterId = `${ids}-compteur`;
  const [reason, setReason] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const fieldRef = useRef(null);

  // Chaque ouverture repart d'un motif vide.
  useEffect(() => {
    if (open) {
      setReason('');
      setFieldError(null);
    }
  }, [open]);

  function handleSubmit(event) {
    event.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < minLength) {
      setFieldError(t('reasonDialog.tooShort', { count: minLength }));
      fieldRef.current?.focus();
      return;
    }
    onConfirm(trimmed);
  }

  return (
    <Modal open={open} title={title} description={description} onClose={onCancel} busy={loading} initialFocusRef={fieldRef}>
      <form onSubmit={handleSubmit} noValidate>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={fieldId} className="text-sm font-medium text-slate-700">
            {label}
          </label>
          <textarea
            ref={fieldRef}
            id={fieldId}
            rows={3}
            value={reason}
            maxLength={MAX_LENGTH}
            onChange={(event) => {
              setReason(event.target.value);
              if (fieldError) setFieldError(null);
            }}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={[fieldError && fieldErrorId, counterId].filter(Boolean).join(' ')}
            className={`w-full resize-y rounded-lg border px-3 py-2 text-base text-slate-900 shadow-sm transition-colors duration-150 focus:outline-none focus-visible:ring-2 sm:text-sm ${
              fieldError ? 'border-red-400 focus-visible:ring-red-300' : 'border-slate-300 focus-visible:ring-slate-400'
            }`}
          />
          <div className="flex items-start justify-between gap-3">
            <p id={fieldErrorId} className="text-sm text-red-700">
              {fieldError}
            </p>
            <p id={counterId} className="shrink-0 text-xs tabular-nums text-slate-500">
              {reason.length} / {MAX_LENGTH}
            </p>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="min-h-11 rounded-lg px-4 text-sm font-medium text-slate-700 ring-1 ring-slate-300 transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {t('reasonDialog.back')}
          </button>
          <button
            type="submit"
            disabled={loading}
            className="min-h-11 rounded-lg bg-amber-700 px-4 text-sm font-medium text-white shadow-sm transition-colors duration-150 hover:bg-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? t('reasonDialog.sending') : confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
