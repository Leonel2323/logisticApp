import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import FeedbackDialog from '../components/FeedbackDialog';
import Toast from '../components/Toast';

const ToastContext = createContext(null);

// Un succès est un retour bref ; une erreur ou un avertissement ouvre une fenêtre qu'il faut valider.
const DIALOG_TYPES = new Set(['error', 'warning']);

/**
 * Fournit `showToast(message, type)` et `showFeedback({ variant, title, message, confirmLabel })` à tout
 * l'arbre, y compris aux hooks React Query (onSuccess/onError) qui n'ont pas accès à l'état d'une page.
 * - `showToast(…, 'success' | 'info')` : retour bref, refermé seul ;
 * - `showToast(…, 'error' | 'warning')` : fenêtre à valider (les appels existants en profitent sans changer) ;
 * - `showFeedback` : fenêtre explicite, quelle que soit la variante (succès important, import terminé…).
 * Les fenêtres s'affichent une à la fois, dans l'ordre ; un message identique déjà en attente est ignoré.
 * Monté une seule fois à la racine (`App.jsx`), pour rester visible après une redirection.
 */
export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const [queue, setQueue] = useState([]);

  const showFeedback = useCallback(({ variant = 'info', title, message, confirmLabel }) => {
    setQueue((current) => {
      const duplicate = current.some((item) => item.variant === variant && item.message === message && item.title === title);
      return duplicate ? current : [...current, { variant, title, message, confirmLabel }];
    });
  }, []);

  const showToast = useCallback(
    (message, type = 'success') => {
      if (DIALOG_TYPES.has(type)) showFeedback({ variant: type, message });
      else setToast({ message, type });
    },
    [showFeedback]
  );

  const dismissToast = useCallback(() => setToast(null), []);
  const closeDialog = useCallback(() => setQueue((current) => current.slice(1)), []);
  const value = useMemo(() => ({ showToast, showFeedback }), [showToast, showFeedback]);
  const current = queue[0];

  return (
    <ToastContext.Provider value={value}>
      {children}
      <Toast message={toast?.message} type={toast?.type} onDismiss={dismissToast} />
      {/* La clé remet à zéro le focus d'une fenêtre à la suivante. */}
      {current && <FeedbackDialog key={`${queue.length}-${current.message}`} {...current} onClose={closeDialog} />}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast doit être utilisé à l'intérieur de ToastProvider.");
  return ctx;
}
