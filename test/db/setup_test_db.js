/**
 * Prépare la base de test locale « fortrans_test » (PostgreSQL 18, port 5433) : création, compatibilité
 * Supabase (schéma extensions, rôles anon / authenticated, fuseau UTC), migrations Knex, seed.
 * pgvector n'est pas requis (migrations conditionnelles).
 *
 * La base Supabase est la production : avant toute écriture, le script vérifie l'adresse (hôte local,
 * port 5433, base fortrans_test, différente de DATABASE_URL de backend/.env), puis l'identité du serveur
 * réellement joint (port, absence des rôles supabase_*). Au moindre écart, il s'arrête sans rien écrire.
 *
 * Configuration : test/.env.test (copie de test/.env.test.example, jamais commitée).
 * Usage, depuis D:\logisticApp :
 *   node test/db/setup_test_db.js            crée la base si besoin, applique les migrations, charge le seed
 *   node test/db/setup_test_db.js --check    contrôles seuls, aucune écriture
 *   node test/db/setup_test_db.js --no-seed  migrations seules
 *   node test/db/setup_test_db.js --reset    supprime puis recrée fortrans_test (départ propre)
 */
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
const guard = require('./hostGuard');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const BACKEND_DIR = path.join(REPO_ROOT, 'backend');
const ENV_FILE = path.join(REPO_ROOT, 'test', '.env.test');
const BACKEND_ENV_FILE = path.join(BACKEND_DIR, '.env');
const MIGRATIONS_DIR = path.join(BACKEND_DIR, 'src', 'db', 'migrations');
const SEEDS_DIR = path.join(BACKEND_DIR, 'src', 'db', 'seeds');
const ENV_KEYS = ['TEST_DATABASE_URL', 'TEST_ADMIN_EMAIL', 'TEST_ADMIN_PASSWORD'];
const DEFAULT_ADMIN_EMAIL = 'test.admin@example.com';

// knex, pg et dotenv sont des dépendances du backend : pas de package.json à la racine.
const backendRequire = createRequire(path.join(BACKEND_DIR, 'package.json'));

const USAGE = `Usage (depuis D:\\logisticApp) :
  node test/db/setup_test_db.js [--check | --no-seed | --reset]
    (sans option)  crée la base si besoin, applique les migrations, charge le seed
    --check        contrôles seuls (adresse et serveur), aucune écriture
    --no-seed      migrations seules
    --reset        supprime puis recrée fortrans_test avant les migrations`;

function parseArgs(argv) {
  const known = new Set(['--check', '--no-seed', '--reset', '--help', '-h']);
  const unknown = argv.filter((arg) => !known.has(arg));
  if (unknown.length) throw new Error(`Option inconnue : ${unknown.join(' ')}\n\n${USAGE}`);
  const args = {
    check: argv.includes('--check'),
    seed: !argv.includes('--no-seed'),
    reset: argv.includes('--reset'),
    help: argv.includes('--help') || argv.includes('-h'),
  };
  if (args.check && (args.reset || argv.includes('--no-seed'))) {
    throw new Error('--check ne se combine avec aucune autre option.');
  }
  return args;
}

/** Variables de test/.env.test ; une variable déjà définie dans le terminal l'emporte. */
function loadTestEnv(dotenv) {
  const fromFile = fs.existsSync(ENV_FILE) ? dotenv.parse(fs.readFileSync(ENV_FILE)) : {};
  const env = {};
  for (const key of ENV_KEYS) {
    const value = process.env[key] !== undefined ? process.env[key] : fromFile[key];
    if (value !== undefined) env[key] = value;
  }
  return { env, fileFound: fs.existsSync(ENV_FILE) };
}

/** DATABASE_URL de backend/.env (la base de l'application), lue sans l'appliquer ni l'afficher. */
function readProductionUrl(dotenv) {
  if (!fs.existsSync(BACKEND_ENV_FILE)) return undefined;
  return dotenv.parse(fs.readFileSync(BACKEND_ENV_FILE)).DATABASE_URL;
}

const step = (label) => console.log(`\n▶ ${label}`);
const ok = (text) => console.log(`  [OK]    ${text}`);
const fail = (text) => console.log(`  [ÉCHEC] ${text}`);
const info = (text) => console.log(`          ${text}`);

/** Vérifie le serveur joint ; lève une erreur (rien n'est écrit) au moindre écart. */
async function assertServer(db, expected) {
  const { rows } = await db.raw(guard.SERVER_IDENTITY_SQL);
  const row = rows[0];
  const check = guard.checkServerIdentity(row, expected);
  if (!check.ok) {
    check.errors.forEach(fail);
    throw new Error('Serveur refusé : aucune écriture faite.');
  }
  const major = Math.floor(row.version / 10000);
  ok(`Serveur PostgreSQL ${major} local, port ${row.port}, base « ${row.db} », pas de rôle Supabase`);
  return row;
}

function makeKnex(knex, connectionString, withMigrations = false) {
  return knex({
    client: 'pg',
    connection: { connectionString },
    pool: { min: 0, max: 2 },
    ...(withMigrations && {
      migrations: { directory: MIGRATIONS_DIR, tableName: 'knex_migrations' },
      seeds: { directory: SEEDS_DIR },
    }),
  });
}

async function databaseExists(admin, name) {
  const { rows } = await admin.raw('SELECT 1 FROM pg_database WHERE datname = ?', [name]);
  return rows.length > 0;
}

async function report(db) {
  step('Bilan de la base de test');
  let good = true;
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.js')).length;
  const { rows: [{ migrated }] } = await db.raw("SELECT to_regclass('public.knex_migrations') IS NOT NULL AS migrated");
  if (!migrated) {
    fail(`Migrations : aucune appliquée (${files} fichiers) — lancer le script sans --check`);
    return false;
  }
  const [, pending] = await db.migrate.list();
  const { rows: [{ applied }] } = await db.raw('SELECT count(*)::int AS applied FROM knex_migrations');
  if (applied === files && pending.length === 0) ok(`Migrations : ${applied} / ${files} appliquées, aucune en attente`);
  else {
    good = false;
    fail(`Migrations : ${applied} appliquées pour ${files} fichiers, ${pending.length} en attente`);
  }

  const { rows: extensions } = await db.raw('SELECT extname FROM pg_extension ORDER BY extname');
  info(`Extensions : ${extensions.map((row) => row.extname).join(', ')}`);
  const { rows: [{ embeddings }] } = await db.raw("SELECT to_regclass('public.chat_embeddings') IS NOT NULL AS embeddings");
  info(`Table chat_embeddings : ${embeddings ? 'présente (pgvector installé)' : 'absente (pgvector exclu, attendu)'}`);
  const { rows: [{ tables }] } = await db.raw(
    "SELECT count(*)::int AS tables FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
  );
  // La table users vient des toutes premières migrations : elle existe dès que knex_migrations existe.
  const { rows: [{ users }] } = await db.raw('SELECT count(*)::int AS users FROM users');
  const { rows: [{ timezone }] } = await db.raw("SELECT current_setting('TimeZone') AS timezone");
  info(`Tables : ${tables} · utilisateurs : ${users} · fuseau de session : ${timezone}`);
  return good;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(USAGE);
    return;
  }
  const dotenv = backendRequire('dotenv');
  const knex = backendRequire('knex');

  console.log('========================================');
  console.log('   PRÉPARATION DE LA BASE DE TEST');
  console.log('========================================');

  step("Contrôle de l'adresse (avant toute connexion)");
  const { env, fileFound } = loadTestEnv(dotenv);
  if (!fileFound) info('test/.env.test introuvable : variables lues dans le terminal seulement.');
  const testUrl = env.TEST_DATABASE_URL;
  const productionUrl = readProductionUrl(dotenv);
  const urlCheck = guard.checkTestDatabaseUrl(testUrl, { productionUrl });
  if (!urlCheck.ok) {
    urlCheck.errors.forEach(fail);
    throw new Error('Adresse refusée : aucune connexion ouverte, aucune écriture faite.');
  }
  ok(`Cible : ${guard.describeTarget(testUrl)}`);
  if (productionUrl) ok('Différente de DATABASE_URL de backend/.env');
  else info('backend/.env sans DATABASE_URL : comparaison impossible (les autres contrôles suffisent).');

  // Ceinture et bretelles : si un module du backend chargeait sa configuration, il viserait la base de test.
  process.env.DATABASE_URL = testUrl;
  process.env.NODE_ENV = 'development';

  const adminUrl = new URL(testUrl);
  adminUrl.pathname = '/postgres';
  const admin = makeKnex(knex, adminUrl.toString());
  let db;
  try {
    step('Contrôle du serveur joint');
    await assertServer(admin);
    const exists = await databaseExists(admin, guard.TEST_DB.database);

    if (args.check) {
      info(`Base ${guard.TEST_DB.database} : ${exists ? 'existe' : "n'existe pas encore"}`);
      if (exists) {
        db = makeKnex(knex, testUrl, true);
        await assertServer(db, { database: guard.TEST_DB.database });
        if (!(await report(db))) process.exitCode = 1;
      }
      console.log('\nContrôles terminés (aucune écriture).');
      return undefined;
    }

    step('Base et rôles');
    if (args.reset && exists) {
      await admin.raw(`DROP DATABASE ${guard.TEST_DB.database} WITH (FORCE)`);
      ok(`Base ${guard.TEST_DB.database} supprimée (--reset)`);
    }
    if (!exists || args.reset) {
      await admin.raw(`CREATE DATABASE ${guard.TEST_DB.database} ENCODING 'UTF8' TEMPLATE template0`);
      ok(`Base ${guard.TEST_DB.database} créée`);
    } else {
      ok(`Base ${guard.TEST_DB.database} déjà présente (gardée)`);
    }
    await admin.raw(`ALTER DATABASE ${guard.TEST_DB.database} SET timezone TO 'UTC'`);
    ok('Fuseau de la base : UTC (comme Supabase)');
    await admin.raw(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      END $$;
    `);
    ok('Rôles anon et authenticated présents (sans connexion possible)');

    db = makeKnex(knex, testUrl, true);
    await assertServer(db, { database: guard.TEST_DB.database });
    await db.raw('CREATE SCHEMA IF NOT EXISTS extensions');
    ok('Schéma extensions présent');

    step('Migrations');
    const [batch, applied] = await db.migrate.latest();
    if (applied.length) ok(`${applied.length} migration(s) appliquée(s) (lot ${batch})`);
    else ok('Déjà à jour, aucune migration appliquée');

    if (args.seed) {
      step('Seed');
      const password = env.TEST_ADMIN_PASSWORD || '';
      if (password.length < 12) {
        fail('TEST_ADMIN_PASSWORD manquant ou trop court (12 caractères minimum) dans test/.env.test');
        throw new Error('Seed non lancé (migrations faites).');
      }
      process.env.ADMIN_EMAIL = env.TEST_ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL;
      process.env.ADMIN_PASSWORD = password;
      const [files] = await db.seed.run();
      files.forEach((file) => ok(`Seed ${path.basename(file)}`));
      info(`Administrateur de test : ${process.env.ADMIN_EMAIL}`);
    }

    const good = await report(db);
    if (!good) process.exitCode = 1;
    console.log(good ? '\nBase de test prête.' : '\nBase de test incomplète : voir [ÉCHEC] ci-dessus.');
    return undefined;
  } finally {
    await admin.destroy();
    if (db) await db.destroy();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`\nArrêt : ${err.message}`);
    process.exitCode = 1;
  });
}

module.exports = { parseArgs, loadTestEnv };
