#!/usr/bin/env node
/**
 * TESTS DE NON-RÉGRESSION — toutes les suites automatiques (Jest backend, Vitest frontend, pytest service IA)
 * relancées puis comparées, cas par cas, à une RÉFÉRENCE enregistrée sur un commit validé
 * (test/reports/baseline/regression-baseline.json) :
 *   - régression : un test qui réussissait dans la référence échoue maintenant → FAIL ;
 *   - test disparu : présent dans la référence, absent maintenant → FAIL (à justifier, puis nouvelle référence) ;
 *   - test corrigé (échouait, réussit) et nouveaux tests : listés.
 * Lancement :
 *   node test/test_regression.js                   compare à la référence
 *   node test/test_regression.js --save-baseline   enregistre l'exécution comme nouvelle référence
 */
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { main, skip, TEST_ROOT } = require('./lib/report');
const suites = require('./lib/suites');

const BASELINE = path.join(TEST_ROOT, 'reports', 'baseline', 'regression-baseline.json');
const SAVE = process.argv.includes('--save-baseline');
const id = (c) => `${c.file} :: ${c.name}`;

main('REGRESSION TEST RESULTS', 'regression', async (run) => {
  const current = [];
  const collect = (label, result) => {
    suites.record(run, label, result);
    current.push(...result.cases);
  };

  run.section('Backend — Jest (toutes les suites, base simulée)');
  collect('Backend (Jest)', await suites.runJest('regression_backend', suites.listBackendTests()));
  run.section('Frontend — Vitest (toutes les suites)');
  collect('Frontend (Vitest)', await suites.runVitest('regression_frontend'));
  run.section('Service IA — pytest (toutes les suites)');
  collect('Service IA (pytest)', await suites.runPytest('regression_ai'));

  run.section('Comparaison avec la référence');
  const exists = fs.existsSync(BASELINE);
  const baseline = exists ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : null;
  if (baseline) run.note(`Référence : commit ${String(baseline.commit).slice(0, 12)} du ${baseline.saved_at_douala} (${Object.keys(baseline.cases).length} tests).`);

  const now = new Map(current.map((c) => [id(c), c.status]));
  const noBaseline = () => skip('aucune référence enregistrée : lancer une fois « node test/test_regression.js --save-baseline » sur un commit validé');

  await run.check('Aucune régression (réussi dans la référence → échoue maintenant)', () => {
    if (!baseline) noBaseline();
    const regressions = Object.entries(baseline.cases)
      .filter(([key, status]) => status === 'PASS' && ['FAIL', 'ERROR'].includes(now.get(key)))
      .map(([key]) => key);
    assert.deepEqual(regressions, [], `${regressions.length} régression(s) :\n${regressions.slice(0, 30).join('\n')}`);
    return `${Object.values(baseline.cases).filter((s) => s === 'PASS').length} tests réussis dans la référence, tous encore réussis`;
  });

  await run.check('Aucun test de la référence n’a disparu', () => {
    if (!baseline) noBaseline();
    const missing = Object.keys(baseline.cases).filter((key) => !now.has(key));
    assert.deepEqual(missing, [], `${missing.length} test(s) disparu(s) (supprimés, renommés ou suite qui ne se charge plus) :\n${missing.slice(0, 30).join('\n')}`);
  });

  if (baseline) {
    const fixed = [...now].filter(([key, status]) => status === 'PASS' && ['FAIL', 'ERROR'].includes(baseline.cases[key])).map(([key]) => key);
    const added = [...now.keys()].filter((key) => !(key in baseline.cases));
    run.note(`Tests corrigés depuis la référence : ${fixed.length}${fixed.length ? ` — ${fixed.slice(0, 5).join(' ; ')}` : ''}`);
    run.note(`Nouveaux tests depuis la référence : ${added.length}`);
  }

  if (SAVE) {
    const failing = current.filter((c) => c.status === 'FAIL' || c.status === 'ERROR').length;
    fs.mkdirSync(path.dirname(BASELINE), { recursive: true });
    fs.writeFileSync(
      BASELINE,
      `${JSON.stringify({ commit: run.meta.commit, branch: run.meta.branch, uncommitted_changes: run.meta.uncommitted_changes, saved_at: run.meta.started_at, saved_at_douala: run.meta.started_at_douala, cases: Object.fromEntries(now) }, null, 2)}\n`
    );
    run.note(`Nouvelle référence enregistrée : ${suites.relative(BASELINE)} (${now.size} tests${failing ? `, dont ${failing} en échec : ils ne compteront pas comme régressions` : ''}).`);
    if (run.meta.uncommitted_changes) run.note('Attention : des fichiers ne sont pas commités ; la référence ne correspond exactement à aucun commit.');
  }
});
