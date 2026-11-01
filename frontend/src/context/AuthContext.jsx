import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as authService from '../services/authService';
import { setUnauthorizedHandler } from '../services/api';
import { setLanguage } from '../i18n';
import { isSupportedLanguage } from '../i18n/languages';

const AuthContext = createContext(null);

// Clé de traduction (auth:session.refused) : la page de connexion l'affiche dans la langue en cours.
const SESSION_REFUSED = 'auth:session.refused';

// Seul un refus du serveur met fin à la session. Une coupure réseau, un redémarrage de
// l'API ou une erreur 5xx ne dit rien de la validité du jeton : on le garde.
const isSessionRefused = (error) => [401, 403].includes(error?.response?.status);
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
  // Jeton conservé mais compte non relu (serveur injoignable au démarrage).
  const [sessionUnavailable, setSessionUnavailable] = useState(false);

  // Fin de session locale : jeton, utilisateur ET cache de données (poste partagé :
  // l'utilisateur suivant ne doit jamais voir les données du précédent).
  const endSession = useCallback(
    (notice = null) => {
      localStorage.removeItem('token');
      setToken(null);
      setUser(null);
      setSessionNotice(notice);
      setSessionUnavailable(false);
      queryClient.clear();
    },
    [queryClient]
  );

  /** Relit le compte du jeton enregistré. Refus → fin de session ; serveur injoignable → jeton gardé. */
  const checkSession = useCallback(async () => {
    if (!localStorage.getItem('token')) {
      setLoading(false);
      return;
    }
    try {
      const { data } = await authService.me();
      setUser(data.data?.user ?? data.data);
      setSessionUnavailable(false);
    } catch (error) {
      setUser(null);
      if (isSessionRefused(error)) {
        localStorage.removeItem('token');
        setToken(null);
        setSessionUnavailable(false);
      } else {
        setSessionUnavailable(true);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  // La langue du compte est celle de l'interface, sur tous les appareils : le serveur fait foi. Sans compte
  // (connexion, déconnexion) la langue en cours est conservée.
  useEffect(() => {
    if (isSupportedLanguage(user?.language)) setLanguage(user.language);
  }, [user?.language]);

  // Réseau revenu : nouvelle tentative sans attendre un clic.
  useEffect(() => {
    if (!sessionUnavailable) return undefined;
    window.addEventListener('online', checkSession);
    return () => window.removeEventListener('online', checkSession);
  }, [sessionUnavailable, checkSession]);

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
      setSessionUnavailable(false);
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

  /** Nouveau jeton de la même session (après un changement de mot de passe, les anciens sont refusés). */
  const replaceToken = useCallback((fresh) => {
    localStorage.setItem('token', fresh);
    setToken(fresh);
  }, []);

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
      sessionUnavailable,
      retrySession: checkSession,
      login,
      logout,
      refreshUser,
      updateUser,
      replaceToken,
    }),
    [user, token, loading, permissions, can, sessionNotice, clearSessionNotice, sessionUnavailable, checkSession, login, logout, refreshUser, updateUser, replaceToken]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
