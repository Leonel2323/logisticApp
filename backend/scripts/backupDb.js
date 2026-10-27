/**
 * Sauvegarde complète du schéma public de la base actuelle (lecture seule),
 * avant toute migration. Utilise pg_dump 17 ou plus récent, installé sous Windows.
 *
 * Usage : npm run backup:db [-- libellé]        ex. npm run backup:db -- avant-lot-1
 * pg_dump : variable PG_DUMP (chemin complet de pg_dump.exe), sinon celui du PATH.
 * Dossier : BACKUP_DIR, sinon ../logisticApp-backups (à côté du dépôt).
 * Le fichier contient des données réelles : il est refusé à l'intérieur du dépôt.
 * Restauration : pg_restore complète (jamais « données seules », pour que les
 * triggers d'ajout seul soient recréés après le chargement).
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_BACKUP_DIR = path.resolve(REPO_ROOT, '..', 'logisticApp-backups');
const MIN_PG_DUMP_MAJOR = 17; // version du serveur Supabase
const DUMP_OPTIONS = ['--schema=public', '--format=custom', '--no-owner', '--no-privileges'];

/** Dossier de destination, obligatoirement hors du dépôt git. */
function resolveBackupDir(dir) {
  const target = dir ? path.resolve(dir) : DEFAULT_BACKUP_DIR;
  const relative = path.relative(REPO_ROOT, target);
  const inside = relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
  if (inside) throw new Error(`Le dossier de sauvegarde doit être hors du dépôt : ${target}`);
  return target;
}

/**
 * Variables libpq tirées de DATABASE_URL : le mot de passe passe par
 * l'environnement de pg_dump, jamais par la ligne de commande.
 */
function buildPgEnv(databaseUrl) {
  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL n\'est pas une adresse PostgreSQL valide.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('DATABASE_URL n\'est pas une adresse PostgreSQL valide.');
  }
  return {
    PGHOST: url.hostname,
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.replace(/^\//, '')) || 'postgres',
    PGSSLMODE: url.searchParams.get('sslmode') || 'require',
  };
}

function parsePgDumpMajor(output) {
  const match = /pg_dump \(PostgreSQL\) (\d+)/.exec(output || '');
  return match ? Number(match[1]) : null;
}

function backupFileName(date = new Date(), label = '') {
  const stamp = date.toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/:/g, '-');
  const safeLabel = label.trim().replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return `sobro-${stamp}${safeLabel ? `-${safeLabel}` : ''}.dump`;
}

/** Chemin de pg_dump, vérifié présent et assez récent pour le serveur. */
function findPgDump() {
  const bin = process.env.PG_DUMP || 'pg_dump';
  const result = spawnSync(bin, ['--version'], { encoding: 'utf8' });
  const major = result.error ? null : parsePgDumpMajor(result.stdout);
  if (major === null) {
    throw new Error(
      'pg_dump est introuvable. Installez les outils PostgreSQL 17 et indiquez le chemin de '
      + 'pg_dump.exe dans PG_DUMP (backend/.env), ou ajoutez son dossier bin au PATH.',
    );
  }
  if (major < MIN_PG_DUMP_MAJOR) {
    throw new Error(`pg_dump ${major} est trop ancien : la base est en PostgreSQL ${MIN_PG_DUMP_MAJOR}.`);
  }
  return bin;
}

function runDump(bin, pgEnv, filePath) {
  return new Promise((resolve, reject) => {
    const partial = `${filePath}.partial`;
    const child = spawn(bin, [...DUMP_OPTIONS, `--file=${partial}`], {
      env: { ...process.env, ...pgEnv },
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    child.on('error', (err) => {
      fs.rmSync(partial, { force: true });
      reject(new Error(`pg_dump n'a pas pu démarrer (${err.message}).`));
    });
    child.on('close', (code) => {
      const size = fs.existsSync(partial) ? fs.statSync(partial).size : 0;
      if (code !== 0 || size === 0) {
        fs.rmSync(partial, { force: true });
        reject(new Error(`pg_dump a échoué (code ${code}). Aucun fichier n'a été conservé.`));
        return;
      }
      fs.renameSync(partial, filePath);
      resolve(size);
    });
  });
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL est absente de backend/.env.');
  const pgEnv = buildPgEnv(process.env.DATABASE_URL);
  const bin = findPgDump();
  const dir = resolveBackupDir(process.env.BACKUP_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, backupFileName(new Date(), process.argv.slice(2).join(' ')));
  console.log('Sauvegarde en cours (lecture seule)…');
  const size = await runDump(bin, pgEnv, filePath);
  console.log(`Sauvegarde terminée : ${filePath} (${(size / 1024 / 1024).toFixed(2)} Mo)`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`\nSauvegarde interrompue : ${err.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  resolveBackupDir,
  buildPgEnv,
  parsePgDumpMajor,
  DUMP_OPTIONS,
  backupFileName,
  DEFAULT_BACKUP_DIR,
  REPO_ROOT,
};
