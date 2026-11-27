import axios from 'axios';
import i18n from '../i18n';
import { installWakeTracking } from './serverWake';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Langue de l'interface : le serveur répond dans cette langue avant la connexion (le compte décide ensuite).
  config.headers['Accept-Language'] = i18n.language;
  return config;
});

// Appelé quand le serveur refuse la session (token expiré, compte désactivé ou supprimé).
// Enregistré par AuthProvider, qui ferme la session et renvoie vers la connexion.
let onUnauthorized = null;

export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const isSessionRefused =
      error?.response?.status === 401 &&
      // Un mauvais mot de passe à la connexion n'est pas une session expirée.
      !String(error.config?.url ?? '').includes('/auth/login') &&
      Boolean(localStorage.getItem('token'));
    if (isSessionRefused) onUnauthorized?.();
    return Promise.reject(error);
  }
);

// Réveil du serveur (hébergement gratuit) : message « Le serveur démarre… » pendant l'attente.
installWakeTracking(api);

export default api;
