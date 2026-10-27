const { languageOf } = require('./language');
const { translateMessage } = require('./translate');

// Les messages sont écrits en français ; la réponse les rend dans la langue du compte connecté (sinon
// celle du navigateur, sinon le français) : voir locales/ et utils/translate.js.

/** Une réponse qui ne porte qu'un message (« Mot de passe modifié. ») est traduite comme une erreur. */
function localized(res, data) {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const keys = Object.keys(data);
    if (keys.length === 1 && keys[0] === 'message' && typeof data.message === 'string') {
      return { message: translateMessage(data.message, languageOf(res.req)) };
    }
  }
  return data;
}

function success(res, data = null, status = 200) {
  if (status === 204) {
    return res.status(204).end();
  }
  return res.status(status).json({ success: true, data: localized(res, data), error: null });
}

/**
 * @param {object} res
 * @param {string} [error]
 * @param {number} [status]
 * @param {{ language?: string, translated?: boolean }} [options] - language : celle de la requête
 *   (par défaut lue sur res.req) ; translated : le message l'est déjà (erreurs de validation).
 */
function failure(res, error = 'Erreur interne du serveur.', status = 500, { language, translated = false } = {}) {
  const message = translated ? error : translateMessage(error, language ?? languageOf(res.req));
  return res.status(status).json({ success: false, data: null, error: message });
}

module.exports = { success, failure };
