// Langues de l'application : le français (par défaut) et l'anglais. Mêmes codes que le serveur
// (backend/src/constants/languages.js, contrainte users_language_check) : un test le vérifie.
//
// Quelle langue ? Celle du compte quand on est connecté (le serveur fait foi) ; avant la connexion, la
// dernière langue choisie sur cet appareil, sinon celle du navigateur, sinon le français.

export const LANGUAGES = Object.freeze([
  { code: 'fr', label: 'Français', short: 'FR' },
  { code: 'en', label: 'English', short: 'EN' },
]);

export const LANGUAGE_CODES = Object.freeze(LANGUAGES.map((language) => language.code));
export const DEFAULT_LANGUAGE = 'fr';
export const STORAGE_KEY = 'language';

export const isSupportedLanguage = (code) => LANGUAGE_CODES.includes(code);

/** Dernière langue choisie sur cet appareil ; null si absente, inconnue ou si le stockage est indisponible. */
export function readStoredLanguage() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return isSupportedLanguage(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function storeLanguage(code) {
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    // Navigation privée ou stockage bloqué : la langue reste celle de la session, rien de plus.
  }
}

/**
 * Première langue du navigateur que l'application parle (« en-GB » → « en »), sinon null.
 * @param {readonly string[]} [languages] - par défaut navigator.languages
 */
export function languageFromBrowser(languages) {
  const preferred = languages ?? (typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]);
  for (const tag of preferred) {
    const base = String(tag ?? '').toLowerCase().split('-')[0];
    if (isSupportedLanguage(base)) return base;
  }
  return null;
}

export const detectLanguage = () => readStoredLanguage() ?? languageFromBrowser() ?? DEFAULT_LANGUAGE;
