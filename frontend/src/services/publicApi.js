import axios from 'axios';
import i18n from '../i18n';
import { installWakeTracking } from './serverWake';

// Appels SANS compte (page publique d'un bon de sortie) : jamais le jeton de session, seulement la
// langue. Une personne connectée qui ouvre un lien de partage ne transmet pas son identité au serveur.
const publicApi = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
});

publicApi.interceptors.request.use((config) => {
  config.headers['Accept-Language'] = i18n.language;
  return config;
});

// Pages publiques (QR scanné) : souvent le premier appel après une longue pause, donc un réveil.
installWakeTracking(publicApi);

export default publicApi;
