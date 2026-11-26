// Lancement des suites existantes (Jest backend, Vitest frontend, pytest service IA) et lecture de leurs
// rapports machine (JSON, JUnit XML). Les statuts affichés sont ceux des outils eux-mêmes : PASS = cas
// « passed », FAIL = « failed », SKIP = « skipped / pending / todo », ERROR = fichier qui ne s'exécute pas.
// La sortie brute de chaque outil est gardée dans un journal (test/reports/runs/logs/).
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { REPO_ROOT, RUNS_DIR, stamp } = require('./report');

const BACKEND_DIR = path.join(REPO_ROOT, 'backend');
const FRONTEND_DIR = path.join(REPO_ROOT, 'frontend');
const AI_DIR = path.join(REPO_ROOT, 'ai-service');
const LOG_DIR = path.join(RUNS_DIR, 'logs');

const JEST_BIN = path.join(BACKEND_DIR, 'node_modules', 'jest', 'bin', 'jest.js');
const VITEST_BIN = path.join(FRONTEND_DIR, 'node_modules', 'vitest', 'vitest.mjs');
const PYTHON_CANDIDATES = [
  path.join(REPO_ROOT, '.venv', 'Scripts', 'python.exe'), // Windows (CLAUDE.md : ../.venv/Scripts/python)
  path.join(REPO_ROOT, '.venv', 'bin', 'python'),
];

const toPosix = (p) => p.split(path.sep).join('/');
const relative = (abs) => toPosix(path.relative(REPO_ROOT, abs));

/** Lance une commande, sortie écrite dans un journal ; résout { code, logFile } sans jamais rejeter. */
function runLogged(label, command, args, { cwd, env } = {}) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  const logFile = path.join(LOG_DIR, `${label}_${stamp(new Date())}.log`);
  const out = fs.openSync(logFile, 'w');
  fs.writeSync(out, `$ ${command} ${args.join(' ')}\n(cwd: ${cwd})\n\n`);
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, { cwd, env: { ...process.env, ...env, FORCE_COLOR: '0', NO_COLOR: '1' }, stdio: ['ignore', out, out], windowsHide: true });
    } catch (err) {
      fs.closeSync(out);
      resolve({ code: null, logFile, spawnError: err });
      return;
    }
    child.on('error', (err) => {
      fs.closeSync(out);
      resolve({ code: null, logFile, spawnError: err });
    });
    child.on('close', (code) => {
      fs.closeSync(out);
      resolve({ code, logFile });
    });
  });
}

const tail = (file, lines = 25) => {
  try {
    return fs.readFileSync(file, 'utf8').split('\n').slice(-lines).join('\n');
  } catch {
    return '';
  }
};

const firstLines = (text, n = 8) =>
  String(text || '')
    // eslint-disable-next-line no-control-regex
    .replace(/\x1b\[[0-9;]*m/g, '')
    .split('\n')
    .filter((line) => line.trim())
    .slice(0, n)
    .join('\n');

const JEST_STATUS = { passed: 'PASS', failed: 'FAIL', pending: 'SKIP', skipped: 'SKIP', todo: 'SKIP', disabled: 'SKIP', focused: 'PASS' };

/** Rapport JSON au format Jest (aussi produit par Vitest) → cas de test. */
function parseJestJson(json, rootDir) {
  const cases = [];
  for (const suite of json.testResults || []) {
    const file = relative(path.isAbsolute(suite.name) ? suite.name : path.join(rootDir, suite.name));
    const assertions = suite.assertionResults || [];
    if (!assertions.length) {
      // Fichier qui ne s'exécute pas (erreur de chargement, de syntaxe…) : aucun cas, un message.
      if (suite.status === 'failed' || suite.message || suite.testExecError) {
        cases.push({ file, name: '(chargement du fichier)', status: 'ERROR', durationMs: 0, message: firstLines(suite.message || suite.testExecError?.message, 12) });
      }
      continue;
    }
    for (const a of assertions) {
      cases.push({
        file,
        name: a.fullName || [...(a.ancestorTitles || []), a.title].join(' › '),
        status: JEST_STATUS[a.status] || 'ERROR',
        durationMs: Math.round(a.duration || 0),
        message: firstLines((a.failureMessages || []).join('\n')),
      });
    }
    // Suite en échec alors que tous ses cas passent (ex. erreur dans afterAll) : on ne le cache pas.
    if (suite.status === 'failed' && assertions.every((a) => a.status !== 'failed') && suite.message) {
      cases.push({ file, name: '(hooks du fichier)', status: 'ERROR', durationMs: 0, message: firstLines(suite.message, 12) });
    }
  }
  return cases;
}

const decodeXml = (text) =>
  String(text || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#10;/g, '\n')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

function attributes(text) {
  const attrs = {};
  for (const m of text.matchAll(/([\w:-]+)="([^"]*)"/g)) attrs[m[1]] = decodeXml(m[2]);
  return attrs;
}

/** Rapport JUnit XML de pytest → cas de test. */
function parseJUnitXml(xml) {
  const cases = [];
  for (const m of xml.matchAll(/<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const attrs = attributes(m[1]);
    const body = m[2] || '';
    let status = 'PASS';
    let message = '';
    const failure = /<(failure|error|skipped)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/.exec(body);
    if (failure) {
      status = { failure: 'FAIL', error: 'ERROR', skipped: 'SKIP' }[failure[1]];
      const a = attributes(failure[2]);
      message = firstLines(a.message || decodeXml(failure[3]));
    }
    const classPath = (attrs.classname || '').replace(/\./g, '/');
    cases.push({
      file: `ai-service/${classPath}.py`,
      name: attrs.name,
      status,
      durationMs: Math.round(Number(attrs.time || 0) * 1000),
      message,
    });
  }
  return cases;
}

/** Fichiers de test du backend (chemins relatifs à backend/, séparateur /). */
function listBackendTests() {
  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.test\.js$/.test(entry.name) && full.includes(`${path.sep}__tests__${path.sep}`)) found.push(full);
    }
  };
  walk(path.join(BACKEND_DIR, 'src'));
  walk(path.join(BACKEND_DIR, 'scripts'));
  return found.map((full) => toPosix(path.relative(BACKEND_DIR, full))).sort();
}

/** Un fichier de test backend qui passe par la pile HTTP complète d'Express (supertest). */
function usesSupertest(relFile) {
  return /require\(['"]supertest['"]\)/.test(fs.readFileSync(path.join(BACKEND_DIR, relFile), 'utf8'));
}

/**
 * Jest (backend), sur une liste explicite de fichiers. Base simulée : aucune connexion à une base.
 * @returns {Promise<{ cases: object[], error?: string, logFile: string }>}
 */
async function runJest(label, files) {
  if (!fs.existsSync(JEST_BIN)) return { cases: [], error: 'Jest introuvable : lancer « npm install » dans backend/.', logFile: null };
  if (!files.length) return { cases: [], error: 'Aucun fichier de test sélectionné.', logFile: null };
  fs.mkdirSync(LOG_DIR, { recursive: true });
  const output = path.join(LOG_DIR, `${label}_jest_${stamp(new Date())}.json`);
  const args = [JEST_BIN, '--ci', '--json', `--outputFile=${output}`, '--testTimeout=20000', '--runTestsByPath', ...files];
  const { logFile, spawnError } = await runLogged(`${label}_jest`, process.execPath, args, { cwd: BACKEND_DIR });
  if (spawnError) return { cases: [], error: `Jest n'a pas démarré : ${spawnError.message}`, logFile };
  if (!fs.existsSync(output)) return { cases: [], error: `Jest n'a produit aucun rapport. Fin du journal :\n${tail(logFile)}`, logFile };
  return { cases: parseJestJson(JSON.parse(fs.readFileSync(output, 'utf8')), BACKEND_DIR), logFile };
}

/** Vitest (frontend, jsdom). `filters` : sous-chaînes de chemin (toutes les suites si vide). */
async function runVitest(label, filters = []) {
  if (!fs.existsSync(VITEST_BIN)) return { cases: [], error: 'Vitest introuvable : lancer « npm install » dans frontend/.', logFile: null };
  fs.mkdirSync(LOG_DIR, { recursive: true });
  const output = path.join(LOG_DIR, `${label}_vitest_${stamp(new Date())}.json`);
  const args = [VITEST_BIN, 'run', '--reporter=json', `--outputFile=${output}`, '--testTimeout=20000', ...filters];
  const { logFile, spawnError } = await runLogged(`${label}_vitest`, process.execPath, args, { cwd: FRONTEND_DIR });
  if (spawnError) return { cases: [], error: `Vitest n'a pas démarré : ${spawnError.message}`, logFile };
  if (!fs.existsSync(output)) return { cases: [], error: `Vitest n'a produit aucun rapport. Fin du journal :\n${tail(logFile)}`, logFile };
  return { cases: parseJestJson(JSON.parse(fs.readFileSync(output, 'utf8')), FRONTEND_DIR), logFile };
}

function findPython() {
  return PYTHON_CANDIDATES.find((candidate) => fs.existsSync(candidate)) || null;
}

/** pytest (ai-service). `files` relatifs à ai-service/ ; `keyword` : expression -k facultative. */
async function runPytest(label, files = [], keyword = null) {
  const python = findPython();
  if (!python) return { cases: [], skip: 'Environnement Python .venv introuvable à la racine du dépôt (voir test/README.md).', logFile: null };
  fs.mkdirSync(LOG_DIR, { recursive: true });
  const output = path.join(LOG_DIR, `${label}_pytest_${stamp(new Date())}.xml`);
  const args = ['-m', 'pytest', '-q', '-p', 'no:cacheprovider', `--junitxml=${output}`, ...files, ...(keyword ? ['-k', keyword] : [])];
  const { logFile, spawnError } = await runLogged(`${label}_pytest`, python, args, { cwd: AI_DIR });
  if (spawnError) return { cases: [], error: `pytest n'a pas démarré : ${spawnError.message}`, logFile };
  if (!fs.existsSync(output)) return { cases: [], error: `pytest n'a produit aucun rapport. Fin du journal :\n${tail(logFile)}`, logFile };
  return { cases: parseJUnitXml(fs.readFileSync(output, 'utf8')), logFile };
}

/**
 * Tests pytest un par un (identifiants « tests/fichier.py::test_nom »), classés selon leur corps : `http` si le
 * test appelle l'application FastAPI complète (client TestClient), sinon test unitaire de ChatBrain.
 */
function listPytestTests() {
  const dir = path.join(AI_DIR, 'tests');
  const tests = [];
  for (const name of fs.readdirSync(dir).filter((n) => /^test_.*\.py$/.test(n))) {
    const lines = fs.readFileSync(path.join(dir, name), 'utf8').split(/\r?\n/);
    let current = null;
    const flush = () => {
      if (current) tests.push({ id: `tests/${name}::${current.name}`, http: /\bclient\.(get|post|put|patch|delete)\(|TestClient\(|\bapp\.routes\b/.test(current.body.join('\n')) });
    };
    for (const line of lines) {
      const def = /^(?:async\s+)?def\s+(test_\w+)\s*\(/.exec(line);
      if (def) {
        flush();
        current = { name: def[1], body: [] };
      } else if (current && /^\S/.test(line) && !/^#/.test(line)) {
        flush(); // fin du test : nouvelle définition au niveau 0 (décorateur, fonction, classe, variable)
        current = null;
      } else if (current) {
        current.body.push(line);
      }
    }
    flush();
  }
  return tests;
}

/** Ajoute le résultat d'une suite à l'exécution : cas, ou SKIP / ERROR expliqué. */
function record(run, label, result) {
  if (result.skip) run.skip(label, result.skip);
  else if (result.error) run.error(label, result.error);
  else if (!result.cases.length) run.error(label, 'Aucun cas de test exécuté.');
  else run.addCases(result.cases);
  if (result.logFile) run.note(`Journal complet : ${relative(result.logFile)}`);
}

module.exports = {
  BACKEND_DIR,
  FRONTEND_DIR,
  AI_DIR,
  listBackendTests,
  usesSupertest,
  listPytestTests,
  runJest,
  runVitest,
  runPytest,
  record,
  parseJestJson,
  parseJUnitXml,
  relative,
};
