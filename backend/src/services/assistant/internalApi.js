// Exécution d'une fonction de l'assistant : la route GET existante de l'API, appelée en interne avec le jeton
// de la personne connectée. Authentification (compte relu en base), permission, validation Joi et calculs sont
// donc exactement ceux de l'écran ; aucun résultat n'est recalculé à part.
//
// L'application est servie une fois sur la boucle locale (127.0.0.1, port libre), jamais exposée.

const http = require('http');

const TIMEOUT_MS = 15000;

class ToolError extends Error {
  constructor(status, message) {
    super(message || `Erreur ${status}`);
    this.status = status;
  }
}

let baseUrl = null;

async function loopback() {
  if (baseUrl) return baseUrl;
  // Chargé ici : app.js monte les routes de l'assistant, qui mènent à ce module.
  const app = require('../../app');
  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  server.unref();
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  return baseUrl;
}

/**
 * @param {string} authorization en-tête Authorization de la requête d'origine (Bearer …)
 * @returns {(path: string, query?: object) => Promise<any>} appel GET qui renvoie `data`, ou lève ToolError
 */
function createCaller(authorization) {
  return async function call(path, query = {}) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
    }
    const search = params.toString();
    const url = `${await loopback()}${path}${search ? `?${search}` : ''}`;
    const response = await fetch(url, { headers: { authorization }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new ToolError(response.status, body.error);
    return body.data;
  };
}

module.exports = { createCaller, ToolError };
