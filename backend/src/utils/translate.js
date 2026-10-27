const { DEFAULT_LANGUAGE } = require('../constants/languages');

// Catalogues des langues autres que le français (la langue d'écriture des messages du serveur).
const CATALOGS = { en: require('../locales/en') };

/**
 * Message du serveur dans la langue demandée. Le code écrit ses messages en français : pour le
 * français ils sont rendus tels quels ; pour une autre langue, correspondance exacte, puis modèle
 * (valeurs variables), sinon le message français (jamais une réponse vide ni une erreur).
 * @param {unknown} message
 * @param {string} language - 'fr' ou 'en'
 */
function translateMessage(message, language) {
  if (typeof message !== 'string' || language === DEFAULT_LANGUAGE) return message;
  const catalog = CATALOGS[language];
  if (!catalog) return message;
  // hasOwn : « constructor » ou « __proto__ » ne sont jamais des traductions.
  if (Object.hasOwn(catalog.EXACT, message)) return catalog.EXACT[message];
  for (const [pattern, make] of catalog.PATTERNS) {
    const match = message.match(pattern);
    if (match) return make(match);
  }
  return message;
}

module.exports = { translateMessage };
