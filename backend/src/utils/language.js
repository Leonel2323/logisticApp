const { LANGUAGES, DEFAULT_LANGUAGE } = require('../constants/languages');

// Un en-tête Accept-Language légitime tient en quelques dizaines de caractères.
const MAX_HEADER_LENGTH = 200;

/**
 * Langue préférée d'un en-tête Accept-Language, parmi celles de l'application ; le français sinon.
 * Les langues sont lues dans l'ordre donné ; q=0 signifie « refusée ».
 * @param {string|undefined|null} header - ex. « en-GB,en;q=0.9,fr;q=0.8 »
 */
function languageFromHeader(header) {
  if (typeof header !== 'string' || header.length === 0 || header.length > MAX_HEADER_LENGTH) return DEFAULT_LANGUAGE;
  for (const part of header.split(',')) {
    const [tag, ...params] = part.trim().split(';');
    const refused = params.some((param) => /^\s*q\s*=\s*0(\.0+)?\s*$/i.test(param));
    const language = tag.trim().toLowerCase().split('-')[0];
    if (!refused && LANGUAGES.includes(language)) return language;
  }
  return DEFAULT_LANGUAGE;
}

/**
 * Langue d'une requête : celle du compte connecté (c'est lui qui décide), sinon celle du navigateur
 * (connexion, routes publiques), sinon le français.
 */
function languageOf(req) {
  const own = req?.user?.language;
  if (LANGUAGES.includes(own)) return own;
  return languageFromHeader(req?.headers?.['accept-language']);
}

module.exports = { languageFromHeader, languageOf };
