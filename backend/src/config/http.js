// Réglages HTTP qui dépendent de l'environnement. Le développement garde le comportement d'origine ;
// seule la production se resserre (variables NODE_ENV, CORS_ORIGINS, APP_PUBLIC_URL, TRUST_PROXY).

const EXPOSED_HEADERS = ['Content-Disposition']; // le frontend (autre origine) lit le nom des fichiers exportés

const trimSlashes = (value) => value.trim().replace(/\/+$/, '');

/**
 * Options du middleware cors. Hors production : toute origine, comme avant (écran ouvert depuis
 * localhost, 127.0.0.1 ou un téléphone du réseau local). En production : seulement les origines listées
 * dans CORS_ORIGINS (séparées par des virgules), à défaut l'adresse publique de l'application.
 */
function corsOptions({ nodeEnv, corsOrigins, appPublicUrl }) {
  const base = { exposedHeaders: EXPOSED_HEADERS };
  if (nodeEnv !== 'production') return base;
  const listed = String(corsOrigins ?? '')
    .split(',')
    .map(trimSlashes)
    .filter(Boolean);
  return { ...base, origin: listed.length > 0 ? listed : [trimSlashes(String(appPublicUrl ?? ''))] };
}

/**
 * Réglage « trust proxy » d'Express. Par défaut aucun proxy (en local, l'adresse vue est la vraie).
 * Derrière l'hébergeur : un nombre de relais (TRUST_PROXY=1), jamais « tout relais » : une adresse
 * X-Forwarded-For inventée par le client contournerait les limites de débit.
 */
function trustProxySetting(value) {
  const text = String(value ?? '').trim();
  if (!text || text === 'false' || text === '0') return false;
  if (text === 'true') return 1;
  if (/^\d+$/.test(text)) return Number(text);
  return text;
}

/** Journal des requêtes : coloré en local, format standard en production. */
function logFormat(nodeEnv) {
  return nodeEnv === 'production' ? 'combined' : 'dev';
}

module.exports = { corsOptions, trustProxySetting, logFormat };
