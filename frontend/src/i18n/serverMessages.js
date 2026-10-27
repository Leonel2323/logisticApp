import i18n from './index';
import { LANGUAGE_CODES } from './languages';

/**
 * Le message du serveur est-il celui de cette clé, dans l'une des langues de l'application ? Certains
 * écrans reconnaissent un refus du serveur à son texte (« mot de passe actuel incorrect ») : le serveur
 * répond dans la langue du compte, donc le texte attendu existe dans chaque langue.
 * @param {unknown} message
 * @param {string} key - ex. 'auth:serverMessages.wrongCurrentPassword'
 */
export function matchesServerMessage(message, key) {
  return typeof message === 'string' && LANGUAGE_CODES.some((lng) => i18n.t(key, { lng }) === message);
}
