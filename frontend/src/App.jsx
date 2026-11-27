import { QueryClientProvider } from '@tanstack/react-query';
import ErrorBoundary from './components/ErrorBoundary';
import ServerWakeNotice from './components/ServerWakeNotice';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import AppRouter from './router/AppRouter';
import { createQueryClient } from './queryClient';

const queryClient = createQueryClient();

export default function App() {
  return (
    // Dernier recours : une erreur hors des pages (ex. au démarrage) n'affiche pas d'écran blanc.
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <AppRouter />
          </AuthProvider>
          {/* Toutes les pages, connexion et pages publiques comprises. */}
          <ServerWakeNotice />
        </ToastProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
