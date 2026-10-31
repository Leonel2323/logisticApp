import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { DEFAULT_LANGUAGE, LANGUAGE_CODES, detectLanguage, isSupportedLanguage, storeLanguage } from './languages';
import frAssistant from './locales/fr/assistant.json';
import frAuth from './locales/fr/auth.json';
import frBilling from './locales/fr/billing.json';
import frCommon from './locales/fr/common.json';
import frDashboard from './locales/fr/dashboard.json';
import frDownloads from './locales/fr/downloads.json';
import frExits from './locales/fr/exits.json';
import frHistory from './locales/fr/history.json';
import frNav from './locales/fr/nav.json';
import frProfile from './locales/fr/profile.json';
import enAssistant from './locales/en/assistant.json';
import enAuth from './locales/en/auth.json';
import enBilling from './locales/en/billing.json';
import enCommon from './locales/en/common.json';
import enDashboard from './locales/en/dashboard.json';
import enDownloads from './locales/en/downloads.json';
import enExits from './locales/en/exits.json';
import enHistory from './locales/en/history.json';
import enNav from './locales/en/nav.json';
import enProfile from './locales/en/profile.json';

// Un fichier par module : chaque module ajoute le sien (bookings, conteneurs…) avec son écran.
export const NAMESPACES = ['common', 'nav', 'auth', 'profile', 'exits', 'history', 'dashboard', 'downloads', 'billing', 'assistant'];

export const resources = {
  fr: { common: frCommon, nav: frNav, auth: frAuth, profile: frProfile, exits: frExits, history: frHistory, dashboard: frDashboard, downloads: frDownloads, billing: frBilling, assistant: frAssistant },
  en: { common: enCommon, nav: enNav, auth: enAuth, profile: enProfile, exits: enExits, history: enHistory, dashboard: enDashboard, downloads: enDownloads, billing: enBilling, assistant: enAssistant },
};

i18n.use(initReactI18next).init({
  resources,
  lng: detectLanguage(),
  // Une clé absente d'une langue s'affiche en français, jamais sous forme de clé technique.
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: LANGUAGE_CODES,
  ns: NAMESPACES,
  defaultNS: 'common',
  // React échappe déjà ce qu'il affiche.
  interpolation: { escapeValue: false },
  returnNull: false,
  // Les textes sont embarqués : aucun chargement asynchrone, donc aucun écran vide au démarrage.
  initAsync: false,
  react: { useSuspense: false },
});

// La langue choisie est gardée sur l'appareil (page de connexion) et déclarée au navigateur
// (lecteurs d'écran, césure, correcteur orthographique).
function declare(language) {
  if (typeof document !== 'undefined') document.documentElement.lang = language;
  storeLanguage(language);
}
declare(i18n.language);
i18n.on('languageChanged', declare);

/** Change la langue de l'interface (sans toucher au compte : voir useUpdateProfile). Une langue inconnue est ignorée. */
export async function setLanguage(code) {
  if (!isSupportedLanguage(code) || code === i18n.language) return i18n.language;
  await i18n.changeLanguage(code);
  return i18n.language;
}

export default i18n;
