import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as authService from '../services/authService';
import { setUnauthorizedHandler } from '../services/api';

const AuthContext = createContext(null);

const SESSION_REFUSED =
  'Votre session a expiré ou votre compte a été désactivé. Reconnectez-vous.';
const NO_PERMISSIONS = [];

/**
 * Session et droits de l'utilisateur. Les droits viennent uniquement de /auth/me
 * (`permissions`) : `can()` ne regarde jamais le rôle, le serveur reste seul juge.
 */
export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState(null);

  // Fin de session locale : jeton, utilisateur ET cache de données (poste partagé :
  // l'utilisateur suivant ne doit jamais voir les données du précédent).
  const endSession = useCallback(
    (notice = null) => {
      localStorage.removeItem('token');
      setToken(null);
      setUser(null);
      setSessionNotice(notice);
      queryClient.clear();
    },
    [queryClient]
  );

  useEffect(() => {
    async function checkSession() {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const { data } = await authService.me();
        setUser(data.data?.user ?? data.data);
      } catch {
        localStorage.removeItem('token');
        setToken(null);
        setUser(null);
      } finally {
        setLoading(false);
      }
    }
    checkSession();
    // Ne doit s'exécuter qu'une fois au montage, pas à chaque changement de token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Toute réponse 401 (session expirée, compte désactivé) ferme la session.
  useEffect(() => {
    setUnauthorizedHandler(() => endSession(SESSION_REFUSED));
    return () => setUnauthorizedHandler(null);
  }, [endSession]);

  const login = useCallback(
    async (email, password) => {
      const { data } = await authService.login(email, password);
      const { token: newToken, user: newUser } = data.data;
      // Données d'une session précédente : jamais visibles du nouvel utilisateur.
      queryClient.clear();
      localStorage.setItem('token', newToken);
      setToken(newToken);
      setUser(newUser);
      setSessionNotice(null);
      return newUser;
    },
    [queryClient]
  );

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // Le backend est peut-être injoignable : on nettoie quand même la session locale.
    }
    endSession(null);
  }, [endSession]);

  /** Relit le compte (après un changement de mot de passe, par exemple). */
  const refreshUser = useCallback(async () => {
    const { data } = await authService.me();
    const fresh = data.data?.user ?? data.data;
    setUser(fresh);
    return fresh;
  }, []);

  /** Remplace le compte par une réponse du serveur (ex. PATCH /auth/me). */
  const updateUser = useCallback((fresh) => setUser(fresh), []);

  const clearSessionNotice = useCallback(() => setSessionNotice(null), []);

  const permissions = user?.permissions ?? NO_PERMISSIONS;
  const can = useCallback((permission) => permissions.includes(permission), [permissions]);

  const value = useMemo(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(token),
      loading,
      permissions,
      can,
      mustChangePassword: user?.must_change_password === true,
      sessionNotice,
      clearSessionNotice,
      login,
      logout,
      refreshUser,
      updateUser,
    }),
    [user, token, loading, permissions, can, sessionNotice, clearSessionNotice, login, logout, refreshUser, updateUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
