// Configuration de la base de test (test/.env.test) et double contrôle avant usage : adresse (hôte local,
// port 5433, base fortrans_test, différente de backend/.env), puis identité du serveur joint. Toute
// catégorie qui touche une vraie base passe par ici : sans base de test valide, ses tests sont SKIP.
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
const guard = require('../db/hostGuard');
const { skip, REPO_ROOT } = require('./report');

const BACKEND_DIR = path.join(REPO_ROOT, 'backend');
const ENV_FILE = path.join(REPO_ROOT, 'test', '.env.test');
const backendRequire = createRequire(path.join(BACKEND_DIR, 'package.json'));
const KEYS = ['TEST_DATABASE_URL', 'TEST_ADMIN_EMAIL', 'TEST_ADMIN_PASSWORD', 'TEST_ROLE_PASSWORD'];

/** Variables de test/.env.test (une variable du terminal l'emporte). */
function loadConfig() {
  const dotenv = backendRequire('dotenv');
  const fromFile = fs.existsSync(ENV_FILE) ? dotenv.parse(fs.readFileSync(ENV_FILE)) : {};
  const env = {};
  KEYS.forEach((key) => {
    const value = process.env[key] !== undefined ? process.env[key] : fromFile[key];
    if (value !== undefined && value !== '') env[key] = value;
  });
  const backendEnvFile = path.join(BACKEND_DIR, '.env');
  const productionUrl = fs.existsSync(backendEnvFile) ? dotenv.parse(fs.readFileSync(backendEnvFile)).DATABASE_URL : undefined;
  const adminPassword = env.TEST_ADMIN_PASSWORD || '';
  return {
    fileFound: fs.existsSync(ENV_FILE),
    databaseUrl: env.TEST_DATABASE_URL,
    productionUrl,
    adminEmail: env.TEST_ADMIN_EMAIL || 'test.admin@example.com',
    adminPassword,
    // Comptes de test des autres rôles : mot de passe dédié, sinon dérivé de celui de l'admin de test.
    rolePassword: env.TEST_ROLE_PASSWORD || (adminPassword ? `${adminPassword}#role` : ''),
  };
}

/**
 * Base de test prête à l'emploi, ou SKIP motivé (aucune connexion à une base refusée).
 * @returns {Promise<object>} configuration complétée de `target` (sans mot de passe)
 */
async function requireTestDb() {
  const config = loadConfig();
  if (!config.databaseUrl) {
    skip(config.fileFound ? 'TEST_DATABASE_URL vide dans test/.env.test' : 'test/.env.test absent : base de test non configurée (voir test/README.md, étape 2)');
  }
  const check = guard.checkTestDatabaseUrl(config.databaseUrl, { productionUrl: config.productionUrl });
  if (!check.ok) skip(`base de test refusée — ${check.errors.join(' ')}`);
  if (config.adminPassword.length < 12) skip('TEST_ADMIN_PASSWORD manquant ou trop court dans test/.env.test');

  const knex = backendRequire('knex');
  const db = knex({ client: 'pg', connection: { connectionString: config.databaseUrl }, pool: { min: 0, max: 1 } });
  try {
    let row;
    try {
      ({ rows: [row] } = await db.raw(guard.SERVER_IDENTITY_SQL));
    } catch (err) {
      skip(`base de test injoignable (${err.code || err.message}) : PostgreSQL 18 démarré sur le port 5433 ?`);
    }
    const identity = guard.checkServerIdentity(row, { database: guard.TEST_DB.database });
    if (!identity.ok) skip(`serveur refusé — ${identity.errors.join(' ')}`);
    const { rows: [{ migrated }] } = await db.raw("SELECT to_regclass('public.knex_migrations') IS NOT NULL AS migrated");
    if (!migrated) skip('base de test vide : lancer « node test/db/setup_test_db.js » d’abord');
    // Migrations incomplètes (création interrompue) : le backend répondrait 500 partout ; on s'arrête net.
    const files = fs.readdirSync(path.join(BACKEND_DIR, 'src', 'db', 'migrations')).filter((f) => f.endsWith('.js')).length;
    const { rows: [{ applied }] } = await db.raw('SELECT count(*)::int AS applied FROM knex_migrations');
    if (applied < files) {
      skip(`base de test incomplète : ${applied} migrations appliquées sur ${files} — relancer « node test/db/setup_test_db.js » et lire son erreur`);
    }
  } finally {
    await db.destroy();
  }
  return { ...config, target: guard.describeTarget(config.databaseUrl) };
}

/** Connexion Knex à la base de test (à fermer par l'appelant), après requireTestDb(). */
function connect(config) {
  const knex = backendRequire('knex');
  return knex({ client: 'pg', connection: { connectionString: config.databaseUrl }, pool: { min: 0, max: 4 } });
}

module.exports = { loadConfig, requireTestDb, connect, backendRequire, BACKEND_DIR };
