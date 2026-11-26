#!/usr/bin/env node
/**
 * TESTS DE SÉCURITÉ (référence : OWASP API Security Top 10 2023, règles de .claude/rules/security.md).
 *   1. Tests existants (Jest)         : authentification JWT, permissions, limites de débit, erreurs sans détail
 *                                       technique, validations, CORS de production, masquage de l'assistant.
 *   2. Attaques sur le backend réel   : jetons forgés / altérés / expirés, élévation de privilèges, affectation
 *      (base de test)                   de masse, injections, fuite d'informations, énumération de comptes,
 *                                       force brute, en-têtes de sécurité.
 *   3. Analyse statique du dépôt      : secrets dans les fichiers suivis par git (dépôt PUBLIC), .env commités.
 *   4. Dépendances                    : npm audit (backend, frontend), pip-audit (service IA) si installé.
 * Aucun secret n'est jamais affiché : seulement le fichier, la ligne et le type.
 * Lancement : node test/test_security.js [--jest | --live | --static | --deps] [--verbose]
 */
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { main, skip, REPO_ROOT } = require('./lib/report');
const suites = require('./lib/suites');
const testDb = require('./lib/testDb');
const { startBackend, request, login, roleTokens, runSuffix } = require('./lib/services');

const argv = process.argv.slice(2);
const only = ['--jest', '--live', '--static', '--deps'].filter((flag) => argv.includes(flag));
const wants = (flag) => !only.length || only.includes(flag);

const SECURITY_TESTS = [
  'authMiddleware', 'authService', 'authController', 'permissions', 'permissionsMatrix.http', 'routeGuards',
  'rateLimit', 'loginRateLimit.http', 'errorHandler', 'validate', 'http', 'shareToken', 'userValidation',
  'emailValidation', 'users.http', 'questionMasker', 'answerCheck', 'tokenMap', 'projection',
];

const b64url = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
const decodePart = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
function hs256(header, payload, secret) {
  const unsigned = `${b64url(header)}.${b64url(payload)}`;
  return `${unsigned}.${crypto.createHmac('sha256', secret).update(unsigned).digest('base64url')}`;
}

/** Aucun détail technique dans un message d'erreur renvoyé au client. */
function assertNoLeak(res) {
  const text = typeof res.body === 'string' ? res.body : JSON.stringify(res.body);
  assert.doesNotMatch(text, /\n\s+at |node_modules|[A-Z]:\\\\|\/src\/|SELECT |INSERT INTO|syntax error at|pg_|knex/i, `fuite d'information : ${text.slice(0, 200)}`);
}

async function liveAttacks(run) {
  run.section('Attaques sur le backend réel (base de test)');
  let config;
  try {
    config = await testDb.requireTestDb();
  } catch (err) {
    run.skip('Attaques sur le backend réel', err.message);
    return;
  }
  let backend;
  try {
    backend = await startBackend({ databaseUrl: config.databaseUrl });
  } catch (err) {
    run.error('Démarrage du backend sur la base de test', err.message);
    return;
  }
  const { api } = backend;
  const suffix = runSuffix();
  try {
    let tokens;
    await run.check('Préparation : jetons des 4 rôles de test', async () => {
      tokens = await roleTokens(api, config);
    });
    const need = () => tokens || skip('jetons de test indisponibles (test précédent)');

    // --- Jetons
    await run.check('Jeton « alg: none » (non signé) → 401', async () => {
      const { admin } = need();
      const payload = decodePart(admin.split('.')[1]);
      const forged = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url(payload)}.`;
      assert.equal((await request(api, 'GET', '/auth/me', { token: forged })).status, 401);
    });

    await run.check('Jeton signé avec un autre secret → 401', async () => {
      const { admin } = need();
      const payload = decodePart(admin.split('.')[1]);
      const forged = hs256({ alg: 'HS256', typ: 'JWT' }, payload, 'secret-devine-par-un-attaquant');
      assert.equal((await request(api, 'GET', '/auth/me', { token: forged })).status, 401);
    });

    await run.check('Jeton viewer dont le rôle est changé en « admin » (signature d’origine) → 401', async () => {
      const { viewer } = need();
      const [header, payload, signature] = viewer.split('.');
      const tampered = `${header}.${b64url({ ...decodePart(payload), role: 'admin' })}.${signature}`;
      assert.equal((await request(api, 'GET', '/users', { token: tampered })).status, 401);
    });

    await run.check('Jeton expiré (signé avec le vrai secret) → 401', async () => {
      const { admin } = need();
      const envFile = path.join(REPO_ROOT, 'backend', '.env');
      const dotenv = testDb.backendRequire('dotenv');
      const secret = fs.existsSync(envFile) ? dotenv.parse(fs.readFileSync(envFile)).JWT_SECRET : process.env.JWT_SECRET;
      if (!secret) skip('JWT_SECRET introuvable dans backend/.env : impossible de fabriquer un jeton expiré authentique');
      const now = Math.floor(Date.now() / 1000);
      const expired = hs256({ alg: 'HS256', typ: 'JWT' }, { ...decodePart(admin.split('.')[1]), iat: now - 7200, exp: now - 3600 }, secret);
      const res = await request(api, 'GET', '/auth/me', { token: expired });
      assert.equal(res.status, 401);
    });

    await run.check('En-tête Authorization mal formé (« Basic … ») → 401', async () => {
      const res = await request(api, 'GET', '/clients', { headers: { Authorization: 'Basic YWRtaW46YWRtaW4=' } });
      assert.equal(res.status, 401);
    });

    // --- Élévation de privilèges (OWASP API5 : Broken Function Level Authorization)
    await run.check('viewer : créer un compte admin → 403', async () => {
      const { viewer } = need();
      const res = await request(api, 'POST', '/users', { token: viewer, body: { full_name: 'Pirate', email: `pirate.${suffix}@example.com`, role: 'admin', temporary_password: 'MotDePassePirate1' } });
      assert.equal(res.status, 403);
    });

    await run.check('operator : modifier la TVA (paramètres) → 403', async () => {
      const { operator } = need();
      const res = await request(api, 'POST', '/settings/vat', { token: operator, body: { value: { base_rate_bp: 0, additional_pct: 0 } } });
      assert.equal(res.status, 403);
    });

    await run.check('viewer : se donner le rôle admin par son profil → refusé, rôle inchangé', async () => {
      const { viewer } = need();
      const res = await request(api, 'PATCH', '/auth/me', { token: viewer, body: { role: 'admin' } });
      assert.ok([400, 403].includes(res.status), `HTTP ${res.status}`);
      const me = await request(api, 'GET', '/auth/me', { token: viewer });
      assert.equal(me.body.data.role, 'viewer');
    });

    await run.check('supervisor : lire le journal d’audit → 403 (réservé à l’admin)', async () => {
      const { supervisor } = need();
      assert.equal((await request(api, 'GET', '/audit-logs', { token: supervisor })).status, 403);
    });

    // --- Affectation de masse (OWASP API3)
    await run.check('Créer un compte avec un champ « password_hash » imposé → 400', async () => {
      const { admin } = need();
      const res = await request(api, 'POST', '/users', { token: admin, body: { full_name: 'Essai', email: `mass.${suffix}@example.com`, role: 'viewer', temporary_password: 'MotDePasseEssai12', password_hash: 'x' } });
      assert.equal(res.status, 400);
    });

    await run.check('Créer un compte avec un mot de passe de 11 caractères → 400 (12 minimum)', async () => {
      const { admin } = need();
      const res = await request(api, 'POST', '/users', { token: admin, body: { full_name: 'Essai', email: `court.${suffix}@example.com`, role: 'viewer', temporary_password: 'Abcdefgh123' } });
      assert.equal(res.status, 400);
    });

    // --- Injections
    await run.check('Injection SQL dans la recherche (« \' OR \'1\'=\'1 ») → traitée comme du texte, aucune erreur', async () => {
      const { admin } = need();
      const all = await request(api, 'GET', '/clients?limit=1', { token: admin });
      const res = await request(api, 'GET', `/clients?limit=100&search=${encodeURIComponent("' OR '1'='1")}`, { token: admin });
      assert.equal(res.status, 200);
      assert.ok(res.body.data.pagination.total < Math.max(1, all.body.data.pagination.total) || all.body.data.pagination.total === 0, 'la recherche a renvoyé tous les clients');
    });

    await run.check('Injection SQL « ; DROP TABLE clients; -- » → aucune erreur, table intacte', async () => {
      const { admin } = need();
      const res = await request(api, 'GET', `/clients?search=${encodeURIComponent("x'; DROP TABLE clients; --")}`, { token: admin });
      assert.equal(res.status, 200);
      assert.equal((await request(api, 'GET', '/clients', { token: admin })).status, 200);
    });

    await run.check('Identifiant non numérique dans l’URL (« 1 OR 1=1 ») → 400 ou 404, jamais 500', async () => {
      const { admin } = need();
      const res = await request(api, 'GET', `/clients/${encodeURIComponent('1 OR 1=1')}`, { token: admin });
      assert.ok([400, 404].includes(res.status), `HTTP ${res.status}`);
      assertNoLeak(res);
    });

    // --- Fuite d'informations
    await run.check('JSON mal formé → 400, sans pile d’appels ni chemin de fichier', async () => {
      const res = await request(api, 'POST', '/auth/login', { body: '{"email": "a@b.cm", "password": ' });
      assert.equal(res.status, 400);
      assertNoLeak(res);
    });

    await run.check('Corps de requête trop volumineux (2 Mo) → refusé (413), sans plantage', async () => {
      const res = await request(api, 'POST', '/auth/login', { body: { email: 'a@b.cm', password: 'x'.repeat(2 * 1024 * 1024) } });
      assert.equal(res.status, 413);
      assertNoLeak(res);
      assert.ok(backend.alive());
    });

    await run.check('Les réponses de l’API ne contiennent jamais de hachage de mot de passe', async () => {
      const { admin } = need();
      const res = await request(api, 'GET', '/users?limit=100', { token: admin });
      assert.equal(res.status, 200);
      assert.doesNotMatch(JSON.stringify(res.body), /password_hash|\$2[aby]\$/);
    });

    await run.check('En-têtes de sécurité : CSP, HSTS, X-Frame-Options, nosniff ; pas de X-Powered-By', async () => {
      const res = await request(api, 'GET', '/health');
      assert.ok(res.headers.get('content-security-policy'), 'Content-Security-Policy absent');
      assert.ok(res.headers.get('strict-transport-security'), 'Strict-Transport-Security absent');
      assert.ok(res.headers.get('x-frame-options'), 'X-Frame-Options absent');
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('x-powered-by'), null);
    });

    // --- Comptes (OWASP API2 : Broken Authentication) — en dernier : ces essais consomment les limites de connexion.
    await run.check('E-mail inconnu et mauvais mot de passe → même statut, même message (pas d’énumération)', async () => {
      const unknown = await request(api, 'POST', '/auth/login', { body: { email: `inconnu.${suffix}@example.com`, password: 'MotDePasseQuelconque1' } });
      const wrong = await request(api, 'POST', '/auth/login', { body: { email: config.adminEmail, password: 'MotDePasseQuelconque1' } });
      assert.equal(unknown.status, 401);
      assert.equal(wrong.status, 401);
      assert.equal(unknown.body.error, wrong.body.error);
    });

    await run.check('Force brute : 11e essai sur un même compte en 15 min → 429', async () => {
      const email = `force.brute.${suffix}@example.com`;
      const statuses = [];
      for (let i = 0; i < 11; i += 1) {
        statuses.push((await request(api, 'POST', '/auth/login', { body: { email, password: `essai-numero-${i}-xxxx` } })).status);
      }
      assert.deepEqual(statuses.slice(0, 10), Array(10).fill(401), `10 premiers essais : ${statuses.slice(0, 10).join(', ')}`);
      assert.equal(statuses[10], 429, `11e essai : HTTP ${statuses[10]}`);
    });
  } finally {
    await backend.stop();
  }
}

// --- Analyse statique : secrets dans les fichiers suivis par git (le dépôt GitHub est public).
const PLACEHOLDER = /^(|changer?_?moi.*|change[_-]?me.*|votre.*|your.*|xxx+|\*+|<.*>|exemple.*|example.*|todo|password|motdepasse|mot_de_passe|secret|\$\{.*\}|process\.env.*)$/i;
const RULES = [
  { kind: 'Variable sensible renseignée', test: (line) => {
    const m = /^\s*(?:export\s+)?(JWT_SECRET|ASSISTANT_SHARED_SECRET|GEMINI_API_KEY|ADMIN_PASSWORD|TEST_ADMIN_PASSWORD|DATABASE_URL|SUPABASE_[A-Z_]*KEY|[A-Z_]*API_KEY|[A-Z_]*SECRET)\s*=\s*["']?([^"'\s#]*)/.exec(line);
    return m && !PLACEHOLDER.test(m[2]) ? m[1] : null;
  } },
  { kind: 'Adresse PostgreSQL avec mot de passe', test: (line, file) => {
    if (/__tests__|\.test\.|hostGuard/.test(file)) return null;
    const m = /postgres(?:ql)?:\/\/[^:\s/]+:([^@\s]+)@/.exec(line);
    return m && !PLACEHOLDER.test(m[1]) && !/^(MOT_DE_PASSE|VOTRE_MOT_DE_PASSE|CHANGER_MOI|password|pass|pwd)$/i.test(m[1]) ? 'mot de passe en clair' : null;
  } },
  { kind: 'Clé API Google', test: (line) => (/AIza[0-9A-Za-z_-]{35}/.test(line) ? 'AIza…' : null) },
  { kind: 'Clé privée', test: (line) => (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(line) ? 'PEM' : null) },
  { kind: 'Jeton JWT en dur', test: (line, file) => (/__tests__|\.test\./.test(file) ? null : /eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{20,}/.test(line) ? 'eyJ…' : null) },
];

function trackedFiles() {
  return execFileSync('git', ['ls-files', '-z'], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
}

async function staticChecks(run) {
  run.section('Analyse statique du dépôt (fichiers suivis par git)');
  let files;
  try {
    files = trackedFiles();
  } catch (err) {
    run.error('Liste des fichiers suivis', `git indisponible : ${err.message}`);
    return;
  }
  await run.check('Aucun fichier .env suivi par git', () => {
    const envFiles = files.filter((f) => /(^|\/)\.env(\.[^/]*)?$/.test(f) && !/\.example$/.test(f));
    assert.deepEqual(envFiles, [], `fichiers .env suivis : ${envFiles.join(', ')}`);
  });

  await run.check('Les fichiers de secrets locaux sont ignorés par git (backend/.env, ai-service/.env, test/.env.test)', () => {
    const notIgnored = ['backend/.env', 'ai-service/.env', 'test/.env.test'].filter((f) => {
      try {
        execFileSync('git', ['check-ignore', '-q', f], { cwd: REPO_ROOT, stdio: 'ignore' });
        return false;
      } catch {
        return true;
      }
    });
    assert.deepEqual(notIgnored, [], `non ignorés : ${notIgnored.join(', ')}`);
  });

  await run.check(`Aucun secret dans les ${files.length} fichiers suivis (valeurs jamais affichées)`, () => {
    const findings = [];
    for (const file of files) {
      const full = path.join(REPO_ROOT, file);
      let text;
      try {
        const stat = fs.statSync(full);
        if (stat.size > 2 * 1024 * 1024) continue;
        const buffer = fs.readFileSync(full);
        if (buffer.includes(0)) continue; // fichier binaire
        text = buffer.toString('utf8');
      } catch {
        continue; // supprimé du disque mais encore suivi
      }
      text.split('\n').forEach((line, index) => {
        for (const rule of RULES) {
          const hit = rule.test(line, file);
          if (hit) findings.push(`${file}:${index + 1} — ${rule.kind} (${hit})`);
        }
      });
    }
    assert.equal(findings.length, 0, `${findings.length} secret(s) probable(s) :\n${findings.slice(0, 30).join('\n')}${findings.length > 30 ? '\n…' : ''}`);
  });
  run.note('L’historique git n’est pas analysé ici (anciens commits) : utiliser gitleaks pour cela (voir test/README.md).');
}

// --- Dépendances
function npmAudit(dir) {
  const result = spawnSync('npm', ['audit', '--omit=dev', '--json'], { cwd: dir, encoding: 'utf8', shell: true, maxBuffer: 64 * 1024 * 1024, timeout: 120000 });
  let json;
  try {
    json = JSON.parse(result.stdout);
  } catch {
    return { error: (result.stderr || result.error?.message || 'sortie illisible').slice(0, 500) };
  }
  if (json.error) {
    const text = JSON.stringify(json.error);
    if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|network/i.test(text)) return { offline: true };
    return { error: text.slice(0, 500) };
  }
  return { counts: json.metadata?.vulnerabilities || {} };
}

async function dependencyChecks(run) {
  run.section('Dépendances (vulnérabilités connues)');
  for (const [name, dir] of [['backend', suites.BACKEND_DIR], ['frontend', suites.FRONTEND_DIR]]) {
    await run.check(`npm audit ${name} (production) : aucune vulnérabilité haute ou critique`, () => {
      const audit = npmAudit(dir);
      if (audit.offline) skip('pas d’accès Internet (npm audit interroge le registre npm)');
      if (audit.error) throw new Error(`npm audit n’a pas abouti : ${audit.error}`);
      const c = audit.counts;
      const summary = `critique ${c.critical || 0}, haute ${c.high || 0}, moyenne ${c.moderate || 0}, faible ${c.low || 0}`;
      assert.equal((c.critical || 0) + (c.high || 0), 0, summary);
      return summary;
    });
  }
  await run.check('pip-audit service IA : aucune vulnérabilité connue', () => {
    const exe = ['.venv/Scripts/pip-audit.exe', '.venv/bin/pip-audit'].map((p) => path.join(REPO_ROOT, p)).find((p) => fs.existsSync(p));
    if (!exe) skip('pip-audit non installé (« .venv\\Scripts\\python -m pip install pip-audit »)');
    const result = spawnSync(exe, ['-r', 'requirements.txt', '--format', 'json'], { cwd: suites.AI_DIR, encoding: 'utf8', timeout: 180000 });
    let json;
    try {
      json = JSON.parse(result.stdout);
    } catch {
      if (/ConnectionError|resolve|network/i.test(result.stderr || '')) skip('pas d’accès Internet');
      throw new Error(`pip-audit n’a pas abouti : ${(result.stderr || '').slice(0, 500)}`);
    }
    const vulnerable = (json.dependencies || []).filter((d) => d.vulns?.length);
    assert.equal(vulnerable.length, 0, vulnerable.map((d) => `${d.name} ${d.version} : ${d.vulns.map((v) => v.id).join(', ')}`).join('\n'));
    return `${(json.dependencies || []).length} paquets vérifiés`;
  });
}

main('SECURITY TEST RESULTS', 'security', async (run) => {
  if (wants('--jest')) {
    run.section('Tests de sécurité existants (Jest, base simulée)');
    const all = suites.listBackendTests();
    const files = all.filter((file) => SECURITY_TESTS.includes(path.basename(file).replace(/\.test\.js$/, '')));
    run.note(`${files.length} fichiers : ${files.map((f) => path.basename(f)).join(', ')}`);
    suites.record(run, 'Sécurité (Jest)', await suites.runJest('security_backend', files));
  }
  if (wants('--live')) await liveAttacks(run);
  if (wants('--static')) await staticChecks(run);
  if (wants('--deps')) await dependencyChecks(run);
});
