import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Loader from './Loader';
import SessionUnavailable from './SessionUnavailable';

export const CHANGE_PASSWORD_PATH = '/changer-mot-de-passe';

/**
 * Pages réservées aux utilisateurs connectés.
 * - Sans session : vers la connexion, en mémorisant la page demandée (retour après connexion).
 * - Mot de passe temporaire : seul l'écran de changement est accessible.
 */
export default function PrivateRoute() {
  const { isAuthenticated, loading, mustChangePassword, sessionUnavailable, retrySession, logout } = useAuth();
  const location = useLocation();

  if (loading) {
    return <Loader />;
  }

  // Jeton gardé mais compte non relu : ni la page (droits inconnus), ni la connexion.
  if (sessionUnavailable) {
    return <SessionUnavailable onRetry={retrySession} onLogout={logout} />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }

  const onChangePasswordPage = location.pathname === CHANGE_PASSWORD_PATH;
  if (mustChangePassword && !onChangePasswordPage) {
    return <Navigate to={CHANGE_PASSWORD_PATH} replace />;
  }
  if (!mustChangePassword && onChangePasswordPage) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
