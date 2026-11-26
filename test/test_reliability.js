#!/usr/bin/env node
/**
 * TESTS DE FIABILITÉ — le comportement quand quelque chose tourne mal, et dans la durée.
 *   1. Tests existants : client du service IA (indisponible, délai, modèle de secours Gemini), santé, compteur.
 *   2. Pannes provoquées sur le backend réel :
 *      - base de données injoignable : le service reste en marche, /health/ready répond 503, aucune fuite ;
 *      - service IA (ChatBrain) arrêté : l'assistant le signale, les questions rapides fonctionnent encore ;
 *   3. Durée et concurrence (base de test) : N requêtes d'affilée sans erreur ni dérive des temps de réponse,
 *      créations simultanées sans doublon, données conservées après un redémarrage du backend.
 * Lancement : node test/test_reliability.js [--existing | --faults | --endurance] [--verbose]
 */
const assert = require('node:assert/strict');
const path = require('path');
const { main, skip } = require('./lib/report');
const suites = require('./lib/suites');
const testDb = require('./lib/testDb');
const { startBackend, request, login, roleTokens, freePort, portInUse, runSuffix } = require('./lib/services');
const { enduranceRequests, maxLatencyDriftRatio } = require('./config/thresholds.json').reliability;

const argv = process.argv.slice(2);
const only = ['--existing', '--faults', '--endurance'].filter((flag) => argv.includes(flag));
const wants = (flag) => !only.length || only.includes(flag);

const RELIABILITY_TESTS = ['brainClient', 'healthModel', 'health.http', 'counterService', 'ttlCache', 'db'];

function p95(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(0.95 * sorted.length) - 1)];
}

function assertCleanError(res) {
  assert.ok(res.body && res.body.success === false && typeof res.body.error === 'string', 'enveloppe d’erreur attendue');
  assert.doesNotMatch(res.body.error, /ECONNREFUSED|connect |\n\s+at |node_modules|knex|pg/i, `détail technique exposé : ${res.body.error}`);
}

async function databaseOutage(run) {
  run.section('Panne provoquée : base de données injoignable');
  const port = await freePort();
  if (await portInUse(port)) {
    run.skip('Base injoignable', `le port ${port} est occupé`);
    return;
  }
  // Aucun serveur n'écoute sur ce port : la base est « en panne ». Rien ne peut y être écrit.
  const deadUrl = `postgres://postgres:panne@127.0.0.1:${port}/fortrans_test`;
  let backend;
  try {
    await run.check('Le backend démarre même si la base est injoignable', async () => {
      backend = await startBackend({ databaseUrl: deadUrl, label: 'backend_panne_base' });
    });
    if (!backend) return;
    const { api } = backend;

    await run.check('GET /api/health → 200 (le service vit)', async () => {
      assert.equal((await request(api, 'GET', '/health')).status, 200);
    });

    await run.check('GET /api/health/ready → 503 « Base de données injoignable. »', async () => {
      const res = await request(api, 'GET', '/health/ready');
      assert.equal(res.status, 503);
      assert.equal(res.body.error, 'Base de données injoignable.');
    });

    await run.check('Connexion pendant la panne → erreur propre (5xx), sans détail technique', async () => {
      const res = await request(api, 'POST', '/auth/login', { body: { email: 'personne@example.com', password: 'MotDePasseQuelconque1' } });
      assert.ok(res.status >= 500, `HTTP ${res.status}`);
      assertCleanError(res);
    });

    await run.check('50 requêtes pendant la panne → le processus ne s’arrête pas', async () => {
      for (let i = 0; i < 50; i += 1) await request(api, 'GET', '/health/ready');
      assert.ok(backend.alive(), 'le backend s’est arrêté');
      assert.equal((await request(api, 'GET', '/health')).status, 200);
    });
  } finally {
    if (backend) await backend.stop();
  }
}

async function withTestBackend(run, title, body) {
  run.section(title);
  let config;
  try {
    config = await testDb.requireTestDb();
  } catch (err) {
    run.skip(title, err.message);
    return;
  }
  let backend;
  try {
    backend = await startBackend({ databaseUrl: config.databaseUrl });
  } catch (err) {
    run.error('Démarrage du backend sur la base de test', err.message);
    return;
  }
  try {
    await body({ config, backend });
  } finally {
    await backend.stop();
  }
}

async function brainOutage(run) {
  await withTestBackend(run, 'Panne provoquée : service IA (ChatBrain) arrêté', async ({ config, backend }) => {
    const { api } = backend;
    const { token } = await login(api, config.adminEmail, config.adminPassword);
    let quick;
    await run.check('GET /api/assistant/status → 200, IA signalée « indisponible » ou « non configurée »', async () => {
      const res = await request(api, 'GET', '/assistant/status', { token });
      assert.equal(res.status, 200);
      assert.ok(['indisponible', 'non_configure'].includes(res.body.data.brain), `état : ${res.body.data.brain}`);
      quick = res.body.data.quick;
      return res.body.data.brain;
    });

    await run.check('Une question libre pendant la panne → refus propre, sans plantage', async () => {
      const res = await request(api, 'POST', '/assistant/messages', { token, body: { question: 'Combien de bookings en retard ?' } });
      assert.ok(res.status !== 500, `HTTP ${res.status} : erreur interne`);
      if (res.body?.success === false) assertCleanError(res);
      assert.ok(backend.alive());
      return `HTTP ${res.status}`;
    });

    await run.check('Les questions rapides fonctionnent sans le service IA', async () => {
      const first = Array.isArray(quick) ? quick[0] : null;
      if (!first?.key) skip('aucune question rapide proposée à ce rôle');
      const res = await request(api, 'POST', '/assistant/quick', { token, body: { key: first.key } });
      assert.equal(res.status, 200, `HTTP ${res.status} : ${res.body?.error}`);
      return first.key;
    });
  });
}

async function endurance(run) {
  await withTestBackend(run, 'Durée, concurrence et redémarrage (base de test)', async ({ config, backend: firstBackend }) => {
    let backend = firstBackend;
    const { token } = await login(backend.api, config.adminEmail, config.adminPassword);
    const routes = ['/clients?limit=10', '/bookings?limit=10', '/containers?limit=10', '/dashboard/stats', '/health/ready'];

    await run.check(`${enduranceRequests} requêtes d’affilée : aucune erreur serveur, pas de dérive des temps (p95 fin ≤ ${maxLatencyDriftRatio} × p95 début)`, async () => {
      const times = [];
      const failures = [];
      for (let i = 0; i < enduranceRequests; i += 1) {
        const url = routes[i % routes.length];
        const res = await request(backend.api, 'GET', url, { token });
        times.push(res.ms);
        if (res.status >= 500) failures.push(`${url} → ${res.status}`);
      }
      assert.deepEqual(failures, [], `${failures.length} erreur(s) serveur`);
      const head = p95(times.slice(0, 100));
      const end = p95(times.slice(-100));
      assert.ok(end <= Math.max(head * maxLatencyDriftRatio, head + 20), `p95 début ${head.toFixed(0)} ms, fin ${end.toFixed(0)} ms`);
      return `p95 début ${head.toFixed(0)} ms, fin ${end.toFixed(0)} ms`;
    });

    const suffix = runSuffix();
    await run.check('20 créations de clients simultanées → 20 succès, 20 codes distincts', async () => {
      const results = await Promise.all(
        Array.from({ length: 20 }, (_, i) => request(backend.api, 'POST', '/clients', { token, body: { name: `CONCURRENCE ${suffix} N${String(i).padStart(2, '0')}` } }))
      );
      const statuses = results.map((r) => r.status);
      assert.deepEqual(statuses, Array(20).fill(201), `statuts : ${statuses.join(', ')}`);
      const codes = new Set(results.map((r) => r.body.data.code));
      assert.equal(codes.size, 20, 'codes clients en double');
    });

    let clientId;
    await run.check('Données conservées et jeton toujours valide après un redémarrage du backend', async () => {
      const created = await request(backend.api, 'POST', '/clients', { token, body: { name: `REDEMARRAGE ${suffix}` } });
      assert.equal(created.status, 201);
      clientId = created.body.data.id;
      await backend.stop();
      backend = await startBackend({ databaseUrl: config.databaseUrl, label: 'backend_redemarre' });
      const res = await request(backend.api, 'GET', `/clients/${clientId}`, { token });
      assert.equal(res.status, 200, `HTTP ${res.status}`);
      assert.equal(res.body.data.name, `REDEMARRAGE ${suffix}`);
      // Les comptes de rôle, eux aussi, doivent toujours pouvoir se connecter.
      await roleTokens(backend.api, config);
    });
    // Le backend redémarré doit aussi être arrêté.
    if (backend !== firstBackend) await backend.stop();
  });
}

main('RELIABILITY TEST RESULTS', 'reliability', async (run) => {
  if (wants('--existing')) {
    run.section('Tests de fiabilité existants (Jest, pytest)');
    const files = suites.listBackendTests().filter((file) => RELIABILITY_TESTS.includes(path.basename(file).replace(/\.test\.js$/, '')));
    run.note(`${files.length} fichiers Jest : ${files.map((f) => path.basename(f)).join(', ')}`);
    suites.record(run, 'Fiabilité (Jest)', await suites.runJest('reliability_backend', files));
    suites.record(run, 'Fiabilité du service IA (pytest)', await suites.runPytest('reliability_ai', [], 'fallback or unavailable or network_failure or saturated'));
  }
  if (wants('--faults')) {
    await databaseOutage(run);
    await brainOutage(run);
  }
  if (wants('--endurance')) await endurance(run);
});
