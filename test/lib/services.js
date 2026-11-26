// Démarrage des services pour les tests « en vrai » : le backend Express (node server.js) sur la BASE DE TEST,
// et au besoin le frontend (Vite). Chaque script démarre ses propres processus sur un port libre et les
// arrête à la fin : rien ne dépend d'un serveur lancé à la main, et le backend ne peut pas viser Supabase
// (DATABASE_URL imposée, déjà contrôlée par testDb.requireTestDb ; dotenv ne l'écrase pas).
const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const { REPO_ROOT, RUNS_DIR, stamp, skip } = require('./report');

const BACKEND_DIR = path.join(REPO_ROOT, 'backend');
const FRONTEND_DIR = path.join(REPO_ROOT, 'frontend');
const LOG_DIR = path.join(RUNS_DIR, 'logs');
const VITE_BIN = path.join(FRONTEND_DIR, 'node_modules', 'vite', 'bin', 'vite.js');

/** Port TCP libre sur 127.0.0.1. */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** Vrai si quelque chose écoute sur ce port local. */
function portInUse(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    socket.setTimeout(1000);
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.on('error', () => resolve(false));
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitUntil(probe, { timeoutMs, exited, label, logFile }) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    if (exited()) throw new Error(`${label} s'est arrêté au démarrage. Journal : ${path.relative(REPO_ROOT, logFile)}\n${readTail(logFile)}`);
    try {
      if (await probe()) return;
    } catch (err) {
      lastError = err;
    }
    await sleep(300);
  }
  throw new Error(`${label} ne répond pas après ${timeoutMs / 1000} s (${lastError?.message || 'pas de réponse'}). Journal : ${path.relative(REPO_ROOT, logFile)}`);
}

function readTail(file, lines = 15) {
  try {
    return fs.readFileSync(file, 'utf8').split('\n').slice(-lines).join('\n');
  } catch {
    return '';
  }
}

function spawnLogged(label, args, { cwd, env }) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  const logFile = path.join(LOG_DIR, `${label}_${stamp(new Date())}.log`);
  const out = fs.openSync(logFile, 'w');
  const child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', out, out], windowsHide: true });
  child.on('close', () => fs.closeSync(out));
  return { child, logFile };
}

function stopper(child) {
  return () =>
    new Promise((resolve) => {
      if (child.exitCode !== null || child.signalCode) return resolve();
      const timer = setTimeout(resolve, 5000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      child.kill();
    });
}

/**
 * Backend Express sur la base de test.
 * @param {{ databaseUrl: string, extraEnv?: object, label?: string }} options
 */
async function startBackend({ databaseUrl, extraEnv = {}, label = 'backend', timeoutMs = 30000 }) {
  if (!databaseUrl) throw new Error('startBackend : databaseUrl obligatoire.');
  const port = await freePort();
  const env = {
    ...process.env,
    NODE_ENV: 'development',
    PORT: String(port),
    DATABASE_URL: databaseUrl,
    // Le service IA réel (Render, Gemini) n'est jamais appelé par les tests, sauf adresse fournie ici.
    ASSISTANT_BRAIN_URL: 'http://127.0.0.1:9',
    ...extraEnv,
  };
  const { child, logFile } = spawnLogged(label, ['server.js'], { cwd: BACKEND_DIR, env });
  const baseUrl = `http://127.0.0.1:${port}`;
  const exited = () => child.exitCode !== null;
  await waitUntil(async () => (await fetch(`${baseUrl}/api/health`)).ok, { timeoutMs, exited, label: 'Le backend', logFile });
  return { baseUrl, api: `${baseUrl}/api`, port, logFile, child, alive: () => !exited(), stop: stopper(child) };
}

/** Frontend Vite (serveur de développement) branché sur un backend de test. */
async function startFrontend({ api, timeoutMs = 60000 }) {
  if (!fs.existsSync(VITE_BIN)) skip('Vite introuvable : lancer « npm install » dans frontend/');
  const port = await freePort();
  const env = { ...process.env, VITE_API_URL: api, BROWSER: 'none' };
  const { child, logFile } = spawnLogged('frontend', [VITE_BIN, '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: FRONTEND_DIR, env });
  const baseUrl = `http://127.0.0.1:${port}`;
  const exited = () => child.exitCode !== null;
  await waitUntil(async () => (await fetch(baseUrl)).ok, { timeoutMs, exited, label: 'Le frontend (Vite)', logFile });
  return { baseUrl, port, logFile, child, stop: stopper(child) };
}

/**
 * Requête HTTP vers l'API, chronométrée.
 * @returns {Promise<{ status: number, body: any, headers: Headers, ms: number }>}
 */
async function request(api, method, url, { token, body, headers = {}, timeoutMs = 15000 } = {}) {
  const t0 = performance.now();
  const response = await fetch(`${api}${url}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text();
  let parsed = text;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    /* corps non JSON : gardé en texte */
  }
  return { status: response.status, body: parsed, headers: response.headers, ms: performance.now() - t0 };
}

/** Connexion ; renvoie le jeton ou lève une erreur explicite. */
async function login(api, email, password) {
  const res = await request(api, 'POST', '/auth/login', { body: { email, password } });
  if (res.status !== 200 || !res.body?.data?.token) {
    const error = new Error(`Connexion refusée pour ${email} (HTTP ${res.status}) : ${res.body?.error || 'sans message'}`);
    error.status = res.status;
    throw error;
  }
  return { token: res.body.data.token, user: res.body.data.user };
}

const ROLE_ACCOUNTS = ['supervisor', 'operator', 'viewer'];
const roleEmail = (role) => `test.${role}@example.com`;

/**
 * Comptes de test des rôles supervisor / operator / viewer dans la BASE DE TEST (créés une fois par l'admin,
 * mot de passe temporaire changé comme le ferait l'utilisateur). Renvoie { admin, supervisor, operator, viewer } → jeton.
 */
async function roleTokens(api, config) {
  const tokens = { admin: (await login(api, config.adminEmail, config.adminPassword)).token };
  if (config.rolePassword.length < 12) throw new Error('TEST_ROLE_PASSWORD (ou TEST_ADMIN_PASSWORD) trop court : 12 caractères minimum.');
  for (const role of ROLE_ACCOUNTS) {
    const email = roleEmail(role);
    try {
      tokens[role] = (await login(api, email, config.rolePassword)).token;
      continue;
    } catch (err) {
      if (err.status !== 401) throw err;
    }
    const temporary = `${config.rolePassword}-tmp`;
    const created = await request(api, 'POST', '/users', {
      token: tokens.admin,
      body: { full_name: `Compte de test ${role}`, email, role, temporary_password: temporary },
    });
    if (created.status === 409) {
      throw new Error(`Le compte ${email} existe avec un autre mot de passe : relancer « node test/db/setup_test_db.js --reset ».`);
    }
    if (![200, 201].includes(created.status)) throw new Error(`Création du compte ${email} refusée (HTTP ${created.status}) : ${created.body?.error}`);
    const first = await login(api, email, temporary);
    const changed = await request(api, 'POST', '/auth/change-password', {
      token: first.token,
      body: { current_password: temporary, new_password: config.rolePassword },
    });
    if (![200, 204].includes(changed.status)) throw new Error(`Changement du mot de passe de ${email} refusé (HTTP ${changed.status}) : ${changed.body?.error}`);
    tokens[role] = (await login(api, email, config.rolePassword)).token;
  }
  return tokens;
}

/** Suffixe unique d'une exécution (noms de clients, numéros de booking…). */
const runSuffix = () => new Date().toISOString().replace(/\D/g, '').slice(2, 14);

/** Date du jour à Douala, décalée de `days` jours (AAAA-MM-JJ). */
function doualaDate(days = 0) {
  const date = new Date(Date.now() + days * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Douala' }).format(date);
}

module.exports = {
  startBackend,
  startFrontend,
  request,
  login,
  roleTokens,
  roleEmail,
  freePort,
  portInUse,
  runSuffix,
  doualaDate,
  sleep,
};
