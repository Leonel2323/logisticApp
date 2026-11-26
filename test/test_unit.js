#!/usr/bin/env node
/**
 * TESTS UNITAIRES — chaque fonction, composant ou module isolé, sans base, sans réseau, sans serveur.
 *   1. Backend (Jest)     : services, règles métier (billingMath, invoiceRules…), modèles sur Knex simulé,
 *                           validations Joi, middlewares, migrations (SQL généré) — tous les fichiers de test
 *                           du backend qui ne passent PAS par la pile HTTP (supertest).
 *   2. Frontend (Vitest)  : composants React, hooks, utilitaires (jsdom).
 *   3. Service IA (pytest): ChatBrain (Gemini simulé), hors routes FastAPI.
 * Lancement : node test/test_unit.js [--backend | --frontend | --ai] [--verbose]
 */
const { main } = require('./lib/report');
const suites = require('./lib/suites');

const argv = process.argv.slice(2);
const only = ['--backend', '--frontend', '--ai'].filter((flag) => argv.includes(flag));
const wants = (flag) => !only.length || only.includes(flag);

main('UNIT TEST RESULTS', 'unit', async (run) => {
  run.note('Aucune base, aucun réseau : base de données et Gemini sont simulés par les tests eux-mêmes.');

  if (wants('--backend')) {
    run.section('Backend — Jest (modules isolés, base simulée)');
    const files = suites.listBackendTests().filter((file) => !suites.usesSupertest(file));
    run.note(`${files.length} fichiers de test sélectionnés (ceux qui n'utilisent pas supertest).`);
    suites.record(run, 'Backend (Jest)', await suites.runJest('unit_backend', files));
  }

  // Lancées l'une après l'autre (CLAUDE.md : Vitest échoue en masse s'il tourne en même temps que Jest).
  if (wants('--frontend')) {
    run.section('Frontend — Vitest (composants, hooks, utilitaires)');
    suites.record(run, 'Frontend (Vitest)', await suites.runVitest('unit_frontend'));
  }

  if (wants('--ai')) {
    run.section('Service IA — pytest (ChatBrain, Gemini simulé)');
    const files = suites.listPytestTests().filter((t) => !t.http).map((t) => t.id);
    if (!files.length) run.skip('Service IA (pytest)', 'aucun test unitaire Python');
    else suites.record(run, 'Service IA (pytest)', await suites.runPytest('unit_ai', files));
  }
});
