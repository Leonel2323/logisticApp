#!/usr/bin/env node
/**
 * TESTS DE PERFORMANCE — temps de réponse et débit de l'API sous charge, mesurés sur le backend réel démarré
 * sur la base de test locale (jamais sur Supabase : on saturerait la production).
 * Pour chaque route de test/config/thresholds.json : échauffement, puis N clients simultanés pendant D secondes ;
 * mesure des latences p50 / p95 / p99 / max, du débit (req/s) et du taux d'erreur, comparés aux seuils
 * écrits AVANT l'exécution. PASS si tous les seuils de la route sont respectés, FAIL sinon (écart affiché).
 * Lancement : node test/test_performance.js [--duration=15] [--concurrency=10] [--verbose]
 * Les mesures dépendent de la machine : backend, base et générateur de charge tournent sur le même poste.
 */
const assert = require('node:assert/strict');
const os = require('os');
const { main } = require('./lib/report');
const testDb = require('./lib/testDb');
const { startBackend, request, login } = require('./lib/services');
const thresholds = require('./config/thresholds.json').performance;

const arg = (name, fallback) => {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`));
  const value = found ? Number(found.split('=')[1]) : fallback;
  return Number.isFinite(value) && value > 0 ? value : fallback;
};
const DURATION_S = arg('duration', thresholds.durationSeconds);
const CONCURRENCY = arg('concurrency', thresholds.concurrency);

function percentile(sorted, p) {
  if (!sorted.length) return NaN;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

/** Charge une route : CONCURRENCY boucles pendant DURATION_S secondes. */
async function load(api, endpoint, token) {
  const headers = endpoint.auth === false ? {} : { Authorization: `Bearer ${token}` };
  const latencies = [];
  const statuses = new Map();
  let errors = 0;
  const deadline = Date.now() + DURATION_S * 1000;
  const worker = async () => {
    while (Date.now() < deadline) {
      const t0 = performance.now();
      try {
        const res = await fetch(`${api}${endpoint.path}`, { headers, signal: AbortSignal.timeout(10000) });
        await res.arrayBuffer();
        latencies.push(performance.now() - t0);
        statuses.set(res.status, (statuses.get(res.status) || 0) + 1);
        if (res.status >= 400) errors += 1;
      } catch {
        latencies.push(performance.now() - t0);
        statuses.set('réseau', (statuses.get('réseau') || 0) + 1);
        errors += 1;
      }
    }
  };
  const started = performance.now();
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  const elapsedS = (performance.now() - started) / 1000;
  const sorted = [...latencies].sort((a, b) => a - b);
  return {
    requests: latencies.length,
    rps: latencies.length / elapsedS,
    errorRatePct: latencies.length ? (errors / latencies.length) * 100 : 100,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted[sorted.length - 1],
    statuses: Object.fromEntries(statuses),
  };
}

const ms = (value) => `${Math.round(value)} ms`;

main('PERFORMANCE TEST RESULTS', 'performance', async (run) => {
  run.section('Prérequis');
  let config;
  try {
    config = await testDb.requireTestDb();
  } catch (err) {
    run.skip('Base de test', err.message);
    return;
  }
  const db = testDb.connect(config);
  try {
    const counts = {};
    for (const table of ['clients', 'bookings', 'containers', 'billing_files']) {
      const { rows } = await db.raw(`SELECT count(*)::int AS n FROM ${table}`);
      counts[table] = rows[0].n;
    }
    run.note(`Volume de la base de test : ${Object.entries(counts).map(([t, n]) => `${t} ${n}`).join(' · ')}`);
  } finally {
    await db.destroy();
  }
  run.note(`Poste : ${os.cpus()[0]?.model || 'processeur inconnu'} × ${os.cpus().length}, ${Math.round(os.totalmem() / 2 ** 30)} Go de mémoire`);
  run.note(`Charge : ${CONCURRENCY} clients simultanés, ${DURATION_S} s par route, après ${thresholds.warmupRequests} requêtes d’échauffement.`);

  let backend;
  try {
    backend = await startBackend({ databaseUrl: config.databaseUrl });
  } catch (err) {
    run.error('Démarrage du backend sur la base de test', err.message);
    return;
  }
  try {
    const { token } = await login(backend.api, config.adminEmail, config.adminPassword);
    run.section('Routes mesurées (seuils : test/config/thresholds.json)');
    const table = [];
    for (const endpoint of thresholds.endpoints) {
      const limits = { ...thresholds.defaults, ...endpoint };
      const label = `${endpoint.name} — GET /api${endpoint.path} (p95 ≤ ${limits.p95Ms} ms, p99 ≤ ${limits.p99Ms} ms, erreurs ≤ ${limits.maxErrorRatePct} %, ≥ ${limits.minRequestsPerSecond} req/s)`;
      await run.check(label, async () => {
        for (let i = 0; i < thresholds.warmupRequests; i += 1) {
          await request(backend.api, 'GET', endpoint.path, { token: endpoint.auth === false ? undefined : token });
        }
        const m = await load(backend.api, endpoint, token);
        table.push({ name: endpoint.name, ...m });
        const detail = `${m.requests} req, ${m.rps.toFixed(1)} req/s, p50 ${ms(m.p50)}, p95 ${ms(m.p95)}, p99 ${ms(m.p99)}, max ${ms(m.max)}, erreurs ${m.errorRatePct.toFixed(2)} % ${JSON.stringify(m.statuses)}`;
        const problems = [];
        if (m.p95 > limits.p95Ms) problems.push(`p95 ${ms(m.p95)} > ${limits.p95Ms} ms`);
        if (m.p99 > limits.p99Ms) problems.push(`p99 ${ms(m.p99)} > ${limits.p99Ms} ms`);
        if (m.errorRatePct > limits.maxErrorRatePct) problems.push(`erreurs ${m.errorRatePct.toFixed(2)} % > ${limits.maxErrorRatePct} %`);
        if (m.rps < limits.minRequestsPerSecond) problems.push(`débit ${m.rps.toFixed(1)} < ${limits.minRequestsPerSecond} req/s`);
        assert.equal(problems.length, 0, `${problems.join(' ; ')}\nMesure : ${detail}`);
        return detail;
      });
    }

    if (table.length) {
      console.log('\n  Récapitulatif des mesures');
      console.log(`  ${'Route'.padEnd(30)} ${'req/s'.padStart(7)} ${'p50'.padStart(7)} ${'p95'.padStart(7)} ${'p99'.padStart(7)} ${'erreurs'.padStart(8)}`);
      table.forEach((m) =>
        console.log(`  ${m.name.padEnd(30)} ${m.rps.toFixed(1).padStart(7)} ${ms(m.p50).padStart(7)} ${ms(m.p95).padStart(7)} ${ms(m.p99).padStart(7)} ${`${m.errorRatePct.toFixed(1)} %`.padStart(8)}`)
      );
    }

    await run.check('Le backend est toujours en marche après la charge', async () => {
      assert.ok(backend.alive(), 'le processus du backend s’est arrêté pendant la charge');
      const res = await request(backend.api, 'GET', '/health');
      assert.equal(res.status, 200);
    });
  } finally {
    await backend.stop();
  }
});
