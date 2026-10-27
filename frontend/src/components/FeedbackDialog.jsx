import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertIcon, CheckCircleIcon, InfoIcon, XIcon } from './icons';
import Modal from './Modal';

// Une variante = une icône, une teinte et un bouton de confirmation de la même famille. Les boutons
// sont d'un cran plus foncé (600/700) pour garder un contraste d'au moins 4,5:1 avec le texte blanc.
export const FEEDBACK_VARIANTS = {
  // Confirmation d'une action destructive (suppression) : triangle d'alerte et bouton rouge.
  danger: {
    Icon: AlertIcon,
    disc: 'bg-red-100 text-red-600 ring-red-50',
    button: 'bg-red-600 hover:bg-red-700 focus-visible:ring-red-400',
    role: 'dialog',
  },
  error: {
    Icon: XIcon,
    disc: 'bg-red-100 text-red-600 ring-red-50',
    button: 'bg-red-600 hover:bg-red-700 focus-visible:ring-red-400',
    role: 'alertdialog',
  },
  warning: {
    Icon: AlertIcon,
    disc: 'bg-amber-100 text-amber-700 ring-amber-50',
    button: 'bg-amber-700 hover:bg-amber-800 focus-visible:ring-amber-400',
    role: 'alertdialog',
  },
  success: {
    Icon: CheckCircleIcon,
    disc: 'bg-emerald-100 text-emerald-700 ring-emerald-50',
    button: 'bg-emerald-700 hover:bg-emerald-800 focus-visible:ring-emerald-400',
    role: 'dialog',
  },
  info: {
    Icon: InfoIcon,
    disc: 'bg-sky-100 text-sky-700 ring-sky-50',
    button: 'bg-slate-900 hover:bg-slate-800 focus-visible:ring-slate-400',
    role: 'dialog',
  },
};

/** Pastille d'icône d'une variante : réutilisée par les confirmations (ConfirmDialog). */
export function FeedbackIcon({ variant = 'info' }) {
  const { Icon, disc } = FEEDBACK_VARIANTS[variant] ?? FEEDBACK_VARIANTS.info;
  return (
    <span aria-hidden="true" className={`flex h-12 w-12 items-center justify-center rounded-full ring-8 ${disc}`}>
      <Icon className="h-6 w-6" />
    </span>
  );
}

/**
 * Fenêtre de retour d'une action : erreur, avertissement, réussite ou information. Une erreur et un
 * avertissement sont des `alertdialog` (lus tout de suite, à valider) ; le focus est sur l'unique bouton.
 *
 * @param {Object} props
 * @param {'error'|'warning'|'success'|'info'} [props.variant='info']
 * @param {string} [props.title] - par défaut, le titre de la variante
 * @param {string} props.message
 * @param {string} [props.confirmLabel] - par défaut, le libellé de la variante
 * @param {() => void} props.onClose
 */
export default function FeedbackDialog({ variant = 'info', title, message, confirmLabel, onClose }) {
  const { t } = useTranslation('common');
  const buttonRef = useRef(null);
  const kind = FEEDBACK_VARIANTS[variant] ? variant : 'info';
  const config = FEEDBACK_VARIANTS[kind];

  return (
    <Modal
      open
      role={config.role}
      title={title ?? t(`feedback.${kind}.title`)}
      description={message}
      onClose={onClose}
      initialFocusRef={buttonRef}
      icon={<FeedbackIcon variant={kind} />}
    >
      <button
        ref={buttonRef}
        type="button"
        onClick={onClose}
        className={`min-h-11 w-full cursor-pointer rounded-lg px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${config.button}`}
      >
        {confirmLabel ?? t(`feedback.${kind}.confirm`)}
      </button>
    </Modal>
  );
}
