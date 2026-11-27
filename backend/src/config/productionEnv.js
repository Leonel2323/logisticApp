// Contrôle de la configuration au démarrage en production (NODE_ENV=production).
// Une variable manquante ou fausse arrête le serveur tout de suite, avec la liste des problèmes,
// plutôt que de laisser des erreurs 500 à la connexion ou des QR codes pointant vers localhost.
// Les messages ne citent jamais la valeur d'une variable (secrets).

const { isValidPoolMax, MAX_ALLOWED } = require('./dbPool');

const MIN_JWT_SECRET_LENGTH = 32;

const text = (value) => String(value ?? '').trim();

function parseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function checkJwtSecret(vars, problems) {
  const secret = text(vars.JWT_SECRET);
  if (!secret) {
    problems.push('JWT_SECRET manquant : aucune session ne pourrait être ouverte.');
  } else if (secret.length < MIN_JWT_SECRET_LENGTH) {
    problems.push(`JWT_SECRET trop court : au moins ${MIN_JWT_SECRET_LENGTH} caractères aléatoires.`);
  }
}

function checkDatabaseUrl(vars, problems) {
  const value = text(vars.DATABASE_URL);
  if (!value) {
    problems.push('DATABASE_URL manquant : adresse du pooler Supabase en mode session (port 5432).');
    return;
  }
  const url = parseUrl(value);
  if (!url || !['postgres:', 'postgresql:'].includes(url.protocol)) {
    problems.push('DATABASE_URL invalide : une adresse postgresql://… est attendue.');
    return;
  }
  if (url.searchParams.has('sslmode')) {
    problems.push(
      'DATABASE_URL contient « sslmode » : à retirer. Il remplacerait le réglage SSL de knexfile.js ' +
        '(certificat du pooler Supabase refusé, connexion impossible).'
    );
  }
}

function checkAppPublicUrl(vars, problems) {
  const value = text(vars.APP_PUBLIC_URL);
  if (!value) {
    problems.push('APP_PUBLIC_URL manquant : les QR codes des factures et des bons pointeraient vers localhost.');
    return;
  }
  const url = parseUrl(value);
  if (!url || !url.hostname) {
    problems.push('APP_PUBLIC_URL invalide : adresse complète du frontend attendue (https://…).');
  } else if (url.protocol !== 'https:') {
    problems.push('APP_PUBLIC_URL doit commencer par https:// (adresse imprimée sur les documents).');
  }
}

function checkCorsOrigins(vars, problems) {
  const origins = text(vars.CORS_ORIGINS)
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  // Le navigateur envoie l'origine seule (schéma + hôte + port) : un chemin ne correspondrait jamais.
  const invalid = origins.filter((origin) => {
    const url = parseUrl(origin);
    return !url || url.protocol !== 'https:' || url.origin !== origin;
  });
  if (invalid.length > 0) {
    problems.push(`CORS_ORIGINS : ${invalid.length} origine(s) invalide(s) ; format attendu https://hote[:port], séparées par des virgules.`);
  }
}

function checkPoolMax(vars, problems) {
  if (text(vars.DB_POOL_MAX) && !isValidPoolMax(vars.DB_POOL_MAX)) {
    problems.push(`DB_POOL_MAX invalide : entier de 1 à ${MAX_ALLOWED} attendu.`);
  }
}

/** Liste des problèmes de configuration (vide si tout est correct). */
function checkProductionEnv(vars) {
  const problems = [];
  checkJwtSecret(vars, problems);
  checkDatabaseUrl(vars, problems);
  checkAppPublicUrl(vars, problems);
  checkCorsOrigins(vars, problems);
  checkPoolMax(vars, problems);
  return problems;
}

module.exports = { checkProductionEnv, MIN_JWT_SECRET_LENGTH };
