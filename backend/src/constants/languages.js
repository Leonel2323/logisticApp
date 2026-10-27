// Langues de l'application : le français (par défaut) et l'anglais. Doit rester aligné sur la contrainte
// users_language_check (migration 20261027000001) : un test le vérifie. La langue d'un compte
// (users.language) décide des textes que l'utilisateur voit, y compris les messages du serveur.
const LANGUAGES = Object.freeze(['fr', 'en']);
const DEFAULT_LANGUAGE = 'fr';

module.exports = { LANGUAGES, DEFAULT_LANGUAGE };
