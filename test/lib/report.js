// Collecte et affichage des résultats d'une catégorie de tests, au format demandé pour les captures :
// bandeau, une ligne [PASS] / [FAIL] / [SKIP] / [ERROR] par test, bilan chiffré. Chaque statut vient d'une
// assertion réellement exécutée : rien n'est jamais marqué PASS sans elle.
//
//   PASS  : l'assertion est vérifiée.
//   FAIL  : l'assertion est fausse (le comportement observé n'est pas celui attendu).
//   SKIP  : test non exécuté, faute de prérequis (service arrêté, outil absent) ; la raison est affichée.
//   ERROR : le test n'a pas pu s'exécuter jusqu'au bout (exception inattendue, suite qui ne se charge pas).
//
// Chaque exécution écrit aussi test/reports/runs/<catégorie>_<horodatage>.json et .xml (JUnit), avec le
// commit, la branche, les versions et l'heure : la preuve ne repose pas que sur une capture d'écran.
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');

const TEST_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(TEST_ROOT, '..');
const RUNS_DIR = path.join(TEST_ROOT, 'reports', 'runs');
const LINE = '----------------------------------------';
const BANNER = '========================================';

const STATUSES = ['PASS', 'FAIL', 'SKIP', 'ERROR'];

const useColor = process.stdout.isTTY && !process.env.NO_COLOR && !process.argv.includes('--no-color');
const COLORS = { PASS: 32, FAIL: 31, SKIP: 33, ERROR: 35, dim: 2, bold: 1 };
const paint = (code, text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);

/** Test volontairement non exécuté (prérequis absent) : statut SKIP avec sa raison. */
class SkipError extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'SkipError';
  }
}
const skip = (reason) => {
  throw new SkipError(reason);
};

/** FAIL pour une assertion fausse, ERROR pour toute autre exception, SKIP pour SkipError. */
function classify(err) {
  if (err instanceof SkipError) return 'SKIP';
  if (err instanceof assert.AssertionError || err?.code === 'ERR_ASSERTION') return 'FAIL';
  return 'ERROR';
}

function git(args) {
  try {
    return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function runMetadata(category) {
  const now = new Date();
  const status = git(['status', '--porcelain']);
  return {
    category,
    started_at: now.toISOString(),
    started_at_douala: now.toLocaleString('fr-FR', { timeZone: 'Africa/Douala' }),
    commit: git(['rev-parse', 'HEAD']),
    branch: git(['rev-parse', '--abbrev-ref', 'HEAD']),
    uncommitted_changes: status === null ? null : status.split('\n').filter(Boolean).length,
    node: process.version,
    platform: `${os.type()} ${os.release()} (${process.arch})`,
    host: os.hostname(),
    argv: process.argv.slice(2),
  };
}

function stamp(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

const xmlEscape = (text) =>
  String(text ?? '')
    // Caractères interdits en XML 1.0 (codes de couleur des journaux, etc.).
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function toJUnit(meta, results, durationMs) {
  const groups = new Map();
  results.forEach((result) => {
    const key = result.section || meta.category;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(result);
  });
  const count = (list, status) => list.filter((r) => r.status === status).length;
  const suites = [...groups.entries()].map(([name, list]) => {
    const cases = list
      .map((r) => {
        const time = ((r.durationMs || 0) / 1000).toFixed(3);
        const open = `    <testcase classname="${xmlEscape(r.file || name)}" name="${xmlEscape(r.name)}" time="${time}"`;
        if (r.status === 'PASS') return `${open}/>`;
        const tag = { FAIL: 'failure', ERROR: 'error', SKIP: 'skipped' }[r.status];
        return `${open}>\n      <${tag} message="${xmlEscape((r.message || '').split('\n')[0])}">${xmlEscape(r.message)}</${tag}>\n    </testcase>`;
      })
      .join('\n');
    return `  <testsuite name="${xmlEscape(name)}" tests="${list.length}" failures="${count(list, 'FAIL')}" errors="${count(list, 'ERROR')}" skipped="${count(list, 'SKIP')}">\n${cases}\n  </testsuite>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="${xmlEscape(meta.category)}" timestamp="${meta.started_at}" time="${(durationMs / 1000).toFixed(3)}" tests="${results.length}" failures="${count(results, 'FAIL')}" errors="${count(results, 'ERROR')}" skipped="${count(results, 'SKIP')}">\n${suites.join('\n')}\n</testsuites>\n`;
}

const indent = (text, prefix = '         ') =>
  String(text)
    .split('\n')
    .slice(0, 12)
    .map((line) => `${prefix}${line}`)
    .join('\n');

/**
 * Une exécution d'une catégorie.
 * @param {string} title ex. 'INTEGRATION TEST RESULTS'
 * @param {string} category ex. 'integration' (nom des fichiers de rapport)
 */
function createRun(title, category) {
  const meta = runMetadata(category);
  const startedAt = Date.now();
  const results = [];
  const notes = [];
  const verbose = process.argv.includes('--verbose');
  let section = null;

  console.log(paint(COLORS.bold, BANNER));
  console.log(paint(COLORS.bold, title.padStart(Math.floor((40 + title.length) / 2)).padEnd(40)));
  console.log(paint(COLORS.bold, BANNER));
  console.log(paint(COLORS.dim, `Date (Douala) : ${meta.started_at_douala}`));
  console.log(paint(COLORS.dim, `Commit        : ${meta.commit ? meta.commit.slice(0, 12) : 'inconnu'} (${meta.branch || '?'})${meta.uncommitted_changes ? ` + ${meta.uncommitted_changes} fichier(s) non commité(s)` : ''}`));
  console.log(paint(COLORS.dim, `Node          : ${meta.node} · ${meta.platform}`));

  function printLine(status, name, extra = '') {
    console.log(`${paint(COLORS[status], `[${status}]`)}${' '.repeat(6 - status.length)} ${name}${extra ? paint(COLORS.dim, ` ${extra}`) : ''}`);
  }

  function add(result) {
    const record = { section, ...result };
    if (!STATUSES.includes(record.status)) throw new Error(`Statut inconnu : ${record.status}`);
    results.push(record);
    return record;
  }

  const run = {
    meta,
    results,

    /** Titre d'un groupe de tests. */
    section(name) {
      section = name;
      console.log(`\n${paint(COLORS.bold, `■ ${name}`)}`);
    },

    /** Note affichée et gardée dans le rapport (prérequis, contexte des mesures…). */
    note(text) {
      notes.push(text);
      console.log(paint(COLORS.dim, `  ${text}`));
    },

    /** Exécute une vérification : PASS si elle aboutit, sinon FAIL / SKIP / ERROR selon l'exception. */
    async check(name, fn) {
      const t0 = Date.now();
      try {
        const detail = await fn();
        const record = add({ name, status: 'PASS', durationMs: Date.now() - t0, message: typeof detail === 'string' ? detail : '' });
        printLine('PASS', name, `(${record.durationMs} ms)${record.message ? ` — ${record.message}` : ''}`);
        return true;
      } catch (err) {
        const status = classify(err);
        const message = status === 'ERROR' ? String(err?.stack || err) : String(err?.message ?? err);
        add({ name, status, durationMs: Date.now() - t0, message });
        printLine(status, name, status === 'SKIP' ? `— ${message}` : `(${Date.now() - t0} ms)`);
        if (status !== 'SKIP') console.log(paint(COLORS.dim, indent(message)));
        return false;
      }
    },

    /** Test non exécuté : prérequis absent. */
    skip(name, reason) {
      add({ name, status: 'SKIP', durationMs: 0, message: reason });
      printLine('SKIP', name, `— ${reason}`);
    },

    /** Le test n'a pas pu s'exécuter. */
    error(name, message) {
      add({ name, status: 'ERROR', durationMs: 0, message });
      printLine('ERROR', name);
      console.log(paint(COLORS.dim, indent(message)));
    },

    /**
     * Résultats d'une suite existante (Jest, Vitest, pytest), un enregistrement par cas de test. Affichage
     * par fichier (une ligne, nombre de cas) ; --verbose affiche chaque cas. Les échecs sont toujours détaillés.
     */
    addCases(cases) {
      const byFile = new Map();
      cases.forEach((c) => {
        if (!byFile.has(c.file)) byFile.set(c.file, []);
        byFile.get(c.file).push(c);
        add(c);
      });
      for (const [file, list] of byFile) {
        const counts = Object.fromEntries(STATUSES.map((s) => [s, list.filter((c) => c.status === s).length]));
        const status = counts.ERROR ? 'ERROR' : counts.FAIL ? 'FAIL' : counts.PASS ? 'PASS' : 'SKIP';
        const parts = [`${list.length} test${list.length > 1 ? 's' : ''}`];
        if (counts.FAIL) parts.push(`${counts.FAIL} échec(s)`);
        if (counts.SKIP && status !== 'SKIP') parts.push(`${counts.SKIP} ignoré(s)`);
        if (verbose) {
          printLine(status, file, `(${parts.join(', ')})`);
          list.forEach((c) => printLine(c.status, `  ${c.name}`, `(${c.durationMs || 0} ms)`));
        } else {
          printLine(status, file, `(${parts.join(', ')})`);
        }
        list
          .filter((c) => c.status === 'FAIL' || c.status === 'ERROR')
          .forEach((c) => {
            console.log(paint(COLORS.dim, `         ✗ ${c.name}`));
            if (c.message) console.log(paint(COLORS.dim, indent(c.message, '           ')));
          });
      }
    },

    /** Bilan, rapports JSON et JUnit, code de sortie (1 si FAIL ou ERROR). */
    finish() {
      if (process.env.TEST_SENTINEL === '1') {
        console.log(paint(COLORS.dim, '\n  TEST_SENTINEL=1 : test sentinelle ajouté, il DOIT apparaître en FAIL.'));
        section = 'Sentinelle';
        try {
          assert.equal(1 + 1, 3, 'Échec volontaire : prouve que le script affiche bien un échec.');
        } catch (err) {
          add({ name: '[SENTINELLE] échec volontaire', status: classify(err), durationMs: 0, message: err.message });
          printLine(classify(err), '[SENTINELLE] échec volontaire');
        }
      }

      const durationMs = Date.now() - startedAt;
      const counts = Object.fromEntries(STATUSES.map((s) => [s, results.filter((r) => r.status === s).length]));
      const executed = counts.PASS + counts.FAIL + counts.ERROR;
      const rate = executed ? `${((counts.PASS / executed) * 100).toFixed(1).replace(/\.0$/, '')}%` : 'n/a (aucun test exécuté)';

      console.log(`\n${LINE}`);
      console.log(`TOTAL TESTS       : ${results.length}`);
      console.log(`PASSED            : ${paint(COLORS.PASS, counts.PASS)}`);
      console.log(`FAILED            : ${counts.FAIL ? paint(COLORS.FAIL, counts.FAIL) : 0}`);
      console.log(`SKIPPED           : ${counts.SKIP ? paint(COLORS.SKIP, counts.SKIP) : 0}`);
      console.log(`ERRORS            : ${counts.ERROR ? paint(COLORS.ERROR, counts.ERROR) : 0}`);
      console.log(`SUCCESS RATE      : ${rate}`);
      console.log(paint(COLORS.dim, '                    (réussis / exécutés ; les SKIP ne comptent pas)'));
      console.log(`DURATION          : ${(durationMs / 1000).toFixed(1)} s`);
      console.log(LINE);

      fs.mkdirSync(RUNS_DIR, { recursive: true });
      const base = path.join(RUNS_DIR, `${category}_${stamp(new Date(startedAt))}`);
      const report = { ...meta, duration_ms: durationMs, summary: { total: results.length, ...counts, success_rate: rate }, notes, results };
      fs.writeFileSync(`${base}.json`, `${JSON.stringify(report, null, 2)}\n`);
      fs.writeFileSync(`${base}.xml`, toJUnit(meta, results, durationMs));
      console.log(paint(COLORS.dim, `Rapport JSON  : ${path.relative(REPO_ROOT, `${base}.json`)}`));
      console.log(paint(COLORS.dim, `Rapport JUnit : ${path.relative(REPO_ROOT, `${base}.xml`)}`));
      console.log('\nExecution completed.');

      process.exitCode = counts.FAIL || counts.ERROR ? 1 : 0;
      return report;
    },
  };
  return run;
}

/** Point d'entrée commun : une exception imprévue du script lui-même est affichée comme ERROR. */
function main(title, category, body) {
  const run = createRun(title, category);
  Promise.resolve()
    .then(() => body(run))
    .catch((err) => run.error('Exécution du script', err?.stack || String(err)))
    .finally(() => run.finish());
}

module.exports = { createRun, main, skip, SkipError, classify, toJUnit, xmlEscape, TEST_ROOT, REPO_ROOT, RUNS_DIR, stamp };
