#!/usr/bin/env node
/**
 * TESTS SYSTÈME — l'application assemblée et démarrée comme en vrai (boîte noire) : le backend réel
 * (node server.js) sur la base de test PostgreSQL, le frontend Vite, et le service IA s'il tourne. On
 * vérifie les exigences transverses vues de l'extérieur : démarrage, santé, format des réponses
 * { success, data, error }, authentification, pagination, en-têtes de sécurité, messages en français.
 * Lancement : node test/test_system.js [--verbose]
 */
const assert = require('node:assert/strict');
const { main, skip } = require('./lib/report');
const testDb = require('./lib/testDb');
const { startBackend, startFrontend, request, login } = require('./lib/services');

const AI_URL = process.env.TEST_AI_URL || 'http://127.0.0.1:8000';

/** Enveloppe commune des réponses de l'API. */
function assertEnvelope(body, success) {
  assert.ok(body && typeof body === 'object', 'réponse non JSON');
  assert.deepEqual(Object.keys(body).sort(), ['data', 'error', 'success'], `clés reçues : ${Object.keys(body).join(', ')}`);
  assert.equal(body.success, success);
  if (success) assert.equal(body.error, null);
  else {
    assert.equal(body.data, null);
    assert.equal(typeof body.error, 'string');
  }
}

/** Message lisible en français, sans détail technique. */
function assertFrenchMessage(message) {
  assert.match(message, /[a-zàâçéèêëîïôûùüÿœ]/i);
  assert.doesNotMatch(message, /Network Error|ECONNREFUSED|stack|at \w+ \(|node_modules|SELECT |INSERT /i, `message technique : ${message}`);
}

main('SYSTEM TEST RESULTS', 'system', async (run) => {
  run.section('Prérequis');
  let config;
  try {
    config = await testDb.requireTestDb();
  } catch (err) {
    run.skip('Base de test', err.message);
    return;
  }
  run.note(`Base : ${config.target}`);

  let backend;
  let frontend;
  try {
    await run.check('Le backend démarre sur la base de test', async () => {
      backend = await startBackend({ databaseUrl: config.databaseUrl });
      return `${backend.baseUrl} (journal : test/reports/runs/logs/)`;
    });
    if (!backend) return;
    const { api } = backend;
    let token;

    run.section('Santé et format des réponses');
    await run.check('GET /api/health → 200, service en marche', async () => {
      const res = await request(api, 'GET', '/health');
      assert.equal(res.status, 200);
      // Contrat volontairement figé sans clé `error` (healthController.live, health.http.test.js) : on vérifie
      // ce contrat-là, et on le signale, plutôt que l'enveloppe complète des autres routes.
      assert.deepEqual(res.body, { success: true, data: { status: 'ok' } });
      return 'réponse { success, data } sans clé error : contrat figé de /health (voir health.http.test.js)';
    });

    await run.check('GET /api/health/ready → 200, base de données jointe', async () => {
      const res = await request(api, 'GET', '/health/ready');
      assert.equal(res.status, 200, `HTTP ${res.status} : ${res.body?.error}`);
      assert.equal(res.body.data.database, 'ok');
    });

    await run.check('Route inconnue → 404, enveloppe { success:false, data:null, error } en français', async () => {
      const res = await request(api, 'GET', '/route-qui-n-existe-pas');
      assert.equal(res.status, 404);
      assertEnvelope(res.body, false);
      assert.match(res.body.error, /Route introuvable/);
    });

    run.section('Authentification');
    await run.check('Route protégée sans jeton → 401, message en français', async () => {
      const res = await request(api, 'GET', '/clients');
      assert.equal(res.status, 401);
      assertEnvelope(res.body, false);
      assertFrenchMessage(res.body.error);
    });

    await run.check('Mauvais mot de passe → 401, message en français, aucun jeton', async () => {
      const res = await request(api, 'POST', '/auth/login', { body: { email: config.adminEmail, password: 'mauvais-mot-de-passe' } });
      assert.equal(res.status, 401);
      assertEnvelope(res.body, false);
      assertFrenchMessage(res.body.error);
    });

    await run.check('Connexion de l’administrateur de test → jeton JWT', async () => {
      const session = await login(api, config.adminEmail, config.adminPassword);
      token = session.token;
      assert.equal(token.split('.').length, 3, 'le jeton n’est pas un JWT');
      return config.adminEmail;
    });

    await run.check('GET /api/auth/me → profil et permissions du rôle admin', async () => {
      if (!token) skip('connexion impossible (test précédent)');
      const res = await request(api, 'GET', '/auth/me', { token });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.role, 'admin');
      assert.ok(Array.isArray(res.body.data.permissions) && res.body.data.permissions.includes('invoices:cancel'));
      assert.equal(res.body.data.password_hash, undefined, 'le hachage du mot de passe ne doit jamais sortir');
    });

    run.section('Pagination (10 par défaut, 100 au maximum)');
    await run.check('GET /api/clients sans paramètre → 10 lignes par page au plus', async () => {
      if (!token) skip('connexion impossible');
      const res = await request(api, 'GET', '/clients', { token });
      assert.equal(res.status, 200);
      assert.ok(res.body.data.clients.length <= 10);
      assert.equal(Number(res.body.data.pagination.limit), 10);
      return `${res.body.data.pagination.total} clients en base`;
    });

    await run.check('GET /api/clients?limit=100 → accepté (borne haute)', async () => {
      if (!token) skip('connexion impossible');
      const res = await request(api, 'GET', '/clients?limit=100', { token });
      assert.equal(res.status, 200);
      assert.ok(res.body.data.clients.length <= 100);
    });

    await run.check('GET /api/clients?limit=101 → 400, message en français', async () => {
      if (!token) skip('connexion impossible');
      const res = await request(api, 'GET', '/clients?limit=101', { token });
      assert.equal(res.status, 400);
      assertEnvelope(res.body, false);
      assertFrenchMessage(res.body.error);
    });

    await run.check('GET /api/clients?page=0 → 400 (page commence à 1)', async () => {
      if (!token) skip('connexion impossible');
      const res = await request(api, 'GET', '/clients?page=0', { token });
      assert.equal(res.status, 400);
    });

    run.section('En-têtes HTTP');
    await run.check('En-têtes de sécurité (helmet) présents, X-Powered-By absent', async () => {
      const res = await request(api, 'GET', '/health');
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.ok(res.headers.get('content-security-policy') || res.headers.get('x-frame-options'), 'ni CSP ni X-Frame-Options');
      assert.equal(res.headers.get('x-powered-by'), null);
    });

    run.section('Frontend et service IA');
    await run.check('Le frontend (Vite) démarre et sert l’application branchée sur le backend de test', async () => {
      frontend = await startFrontend({ api });
      const res = await fetch(frontend.baseUrl);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.match(html, /<div id="root">/);
      return frontend.baseUrl;
    });

    await run.check(`Service IA (FastAPI) : GET ${AI_URL}/health`, async () => {
      let res;
      try {
        res = await fetch(`${AI_URL}/health`, { signal: AbortSignal.timeout(3000) });
      } catch {
        skip(`service IA non démarré sur ${AI_URL} (facultatif ; voir test/README.md)`);
      }
      assert.equal(res.status, 200);
    });

    run.section('Stabilité');
    await run.check('Le backend est toujours en marche après tous les tests', async () => {
      assert.ok(backend.alive(), 'le processus du backend s’est arrêté');
      const res = await request(api, 'GET', '/health');
      assert.equal(res.status, 200);
    });
  } finally {
    if (frontend) await frontend.stop();
    if (backend) await backend.stop();
  }
});
