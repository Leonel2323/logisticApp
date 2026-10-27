import { useEffect, useId, useRef } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Boîte de dialogue modale accessible, commune à l'application : titre et description reliés,
 * focus placé à l'ouverture (`initialFocusRef`, sinon premier élément focusable), piège du
 * focus, Échap ou clic à l'extérieur pour fermer, focus rendu à l'élément d'origine.
 * Centrée à l'écran, sur mobile comme sur grand écran.
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {string} props.title
 * @param {string} [props.description]
 * @param {() => void} props.onClose
 * @param {boolean} [props.busy=false] - action en cours : fermeture impossible
 * @param {import('react').RefObject} [props.initialFocusRef]
 * @param {'md'|'lg'|'xl'} [props.size='md'] - xl : formulaire en plusieurs étapes (champs côte à côte)
 * @param {'dialog'|'alertdialog'} [props.role='dialog'] - alertdialog : message qui exige une réponse (erreur, avertissement)
 * @param {import('react').ReactNode} [props.icon] - pastille d'icône au-dessus du titre ; titre et texte sont alors centrés
 */
export default function Modal({ open, title, description, onClose, busy = false, initialFocusRef, size = 'md', role = 'dialog', icon, children }) {
  const ids = useId();
  const titleId = `${ids}-titre`;
  const descriptionId = `${ids}-description`;
  const dialogRef = useRef(null);
  const openerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    openerRef.current = document.activeElement;
    const target = initialFocusRef?.current ?? dialogRef.current?.querySelector(FOCUSABLE);
    target?.focus();
    return () => {
      // Fermeture : le focus revient là où il était.
      if (openerRef.current instanceof HTMLElement) openerRef.current.focus();
    };
    // L'ouverture seule déclenche la mise au point (pas chaque rendu du contenu).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  function close() {
    if (!busy) onClose();
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusables = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div
        data-testid="modal-backdrop"
        aria-hidden="true"
        onClick={close}
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-[2px] transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none"
      />
      <div
        ref={dialogRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        onKeyDown={handleKeyDown}
        className={`relative flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-y-auto overscroll-contain rounded-2xl bg-white p-5 shadow-2xl ring-1 ring-slate-900/5 transition duration-200 ease-out starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none sm:p-6 ${
          size === 'xl' ? 'max-w-2xl' : size === 'lg' ? 'max-w-xl' : 'max-w-md'
        }`}
      >
        {icon && <div className="mb-4 flex justify-center">{icon}</div>}
        <h2 id={titleId} className={`text-lg font-semibold text-slate-900 ${icon ? 'text-center' : ''}`}>
          {title}
        </h2>
        {description && (
          <p id={descriptionId} className={`mt-1.5 text-sm text-slate-600 ${icon ? 'wrap-break-word text-center' : ''}`}>
            {description}
          </p>
        )}
        <div className="mt-5">{children}</div>
      </div>
    </div>
  );
}
