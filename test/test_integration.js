#!/usr/bin/env node
/**
 * TESTS D'INTÉGRATION — plusieurs composants réels assemblés.
 *   1. Backend (Jest + supertest) : la pile HTTP complète d'Express (routes → authentification → permissions →
 *      Joi → contrôleur → service), base simulée.
 *   2. Service IA (pytest)        : l'application FastAPI complète (routes, en-tête secret, schémas).
 *   3. Base réelle (PostgreSQL)   : contraintes, déclencheurs « ajout seul » et compteur sans trou, tels que les
 *      migrations les créent — sur la BASE DE TEST locale uniquement, chaque essai annulé (transaction).
 * Lancement : node test/test_integration.js [--backend | --ai | --db] [--verbose]
 */
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { main } = require('./lib/report');
const suites = require('./lib/suites');
const testDb = require('./lib/testDb');

const argv = process.argv.slice(2);
const only = ['--backend', '--ai', '--db'].filter((flag) => argv.includes(flag));
const wants = (flag) => !only.length || only.includes(flag);

const ROLLBACK = Symbol('rollback');

/** Exécute `fn` dans une transaction toujours annulée : la base de test reste inchangée. */
async function inRolledBackTransaction(db, fn) {
  let result;
  try {
    await db.transaction(async (trx) => {
      result = await fn(trx);
      throw ROLLBACK;
    });
  } catch (err) {
    if (err !== ROLLBACK) throw err;
  }
  return result;
}

/** Attend une erreur PostgreSQL ; renvoie l'erreur pour d'autres vérifications. */
async function expectPgError(promise, { code, message }) {
  try {
    await promise;
  } catch (err) {
    if (code) assert.equal(err.code, code, `code PostgreSQL attendu ${code}, obtenu ${err.code} (${err.message})`);
    if (message) assert.match(err.message, message);
    return err;
  }
  assert.fail('La base a accepté une opération qu’elle devait refuser.');
  return null;
}

async function realDatabase(run) {
  run.section('Base réelle — PostgreSQL local (fortrans_test)');
  let config;
  try {
    config = await testDb.requireTestDb();
  } catch (err) {
    run.skip('Base réelle', err.message);
    return;
  }
  run.note(`Base : ${config.target} — chaque essai est annulé (aucune trace laissée), sauf le compteur 2099 nettoyé à la fin.`);
  const db = testDb.connect(config);
  const counter = testDb.backendRequire('./src/services/counterService');

  try {
    await run.check('Migrations : toutes appliquées, aucune en attente', async () => {
      const files = fs.readdirSync(path.join(testDb.BACKEND_DIR, 'src', 'db', 'migrations')).filter((f) => f.endsWith('.js'));
      const { rows } = await db.raw('SELECT name FROM knex_migrations');
      const applied = new Set(rows.map((r) => r.name));
      const pending = files.filter((f) => !applied.has(f));
      assert.deepEqual(pending, [], `migrations en attente : ${pending.join(', ')}`);
      return `${applied.size} / ${files.length}`;
    });

    await run.check('Journal d’audit : modification refusée (ajout seul)', () =>
      inRolledBackTransaction(db, async (trx) => {
        const [row] = await trx('audit_logs').insert({ action: 'test.integration', resource: 'test' }).returning('id');
        await expectPgError(trx('audit_logs').where({ id: row.id }).update({ action: 'modifie' }), { message: /ajout seul/ });
      })
    );

    await run.check('Journal d’audit : suppression refusée (ajout seul)', () =>
      inRolledBackTransaction(db, async (trx) => {
        const [row] = await trx('audit_logs').insert({ action: 'test.integration', resource: 'test' }).returning('id');
        await expectPgError(trx('audit_logs').where({ id: row.id }).del(), { message: /ajout seul/ });
      })
    );

    await run.check('Journal d’audit : vidage (TRUNCATE) refusé', () =>
      inRolledBackTransaction(db, (trx) => expectPgError(trx.raw('TRUNCATE audit_logs'), { message: /ajout seul/ }))
    );

    await run.check('Caisse : vidage (TRUNCATE) refusé (ajout seul, correction par contre-écriture)', () =>
      inRolledBackTransaction(db, (trx) => expectPgError(trx.raw('TRUNCATE cash_transactions'), { message: /ajout seul/ }))
    );

    await run.check('Catalogue : une prestation sur un compte 47x est refusée (CHECK nature → compte)', () =>
      inRolledBackTransaction(db, async (trx) => {
        const account = await trx('chart_of_accounts').where('account_number', 'like', '47%').first('account_number');
        assert.ok(account, 'aucun compte 47x dans le plan comptable de la base de test');
        const err = await expectPgError(
          trx('billing_items').insert({ code: 'TEST_INTEGRATION', label: 'Essai intégration', label_key: 'essai integration test', nature: 'prestation', account_number: account.account_number }),
          { code: '23514' }
        );
        assert.equal(err.constraint, 'billing_items_account_check');
      })
    );

    await run.check('Catalogue : un débours sans type de pièce accepté est refusé (CHECK pièces)', () =>
      inRolledBackTransaction(db, async (trx) => {
        const account = await trx('chart_of_accounts').where('account_number', 'like', '47%').first('account_number');
        assert.ok(account, 'aucun compte 47x dans le plan comptable de la base de test');
        const err = await expectPgError(
          trx('billing_items').insert({ code: 'TEST_INTEGRATION_D', label: 'Essai débours', label_key: 'essai debours test', nature: 'debours', account_number: account.account_number, allowed_receipt_types: [] }),
          { code: '23514' }
        );
        assert.equal(err.constraint, 'billing_items_receipts_check');
      })
    );

    await run.check('Compteur de documents : numéro rendu si la transaction échoue (aucun trou)', async () => {
      await db('document_counters').where({ year: 2099 }).del();
      const first = await inRolledBackTransaction(db, (trx) => counter.next(trx, 'DEB', '2099-06-15'));
      const second = await db.transaction((trx) => counter.next(trx, 'DEB', '2099-06-15'));
      assert.equal(first, 'DEB9900001');
      assert.equal(second, 'DEB9900001', 'le numéro de la transaction annulée doit être réutilisé');
      return second;
    });

    await run.check('Compteur de documents : 20 émissions simultanées → 20 numéros distincts et consécutifs', async () => {
      await db('document_counters').where({ year: 2099 }).del();
      const numbers = await Promise.all(Array.from({ length: 20 }, () => db.transaction((trx) => counter.next(trx, 'FAC', '2099-06-15'))));
      const expected = Array.from({ length: 20 }, (_, i) => `FAC99${String(i + 1).padStart(5, '0')}`);
      assert.deepEqual([...numbers].sort(), expected);
      return `${numbers.length} numéros, de ${expected[0]} à ${expected[19]}`;
    });

    await run.check('Compteur de documents : type inconnu refusé par la base (CHECK)', () =>
      inRolledBackTransaction(db, (trx) => expectPgError(trx('document_counters').insert({ kind: 'XXX', year: 2099, last_value: 1 }), { code: '23514' }))
    );
  } finally {
    await db('document_counters').where({ year: 2099 }).del().catch(() => {});
    await db.destroy();
  }
}

main('INTEGRATION TEST RESULTS', 'integration', async (run) => {
  if (wants('--backend')) {
    run.section('Backend — pile HTTP Express complète (Jest + supertest, base simulée)');
    const files = suites.listBackendTests().filter((file) => suites.usesSupertest(file));
    run.note(`${files.length} fichiers de test sélectionnés (ceux qui passent par supertest).`);
    suites.record(run, 'Backend HTTP (Jest)', await suites.runJest('integration_backend', files));
  }

  if (wants('--ai')) {
    run.section('Service IA — application FastAPI complète (pytest)');
    const files = suites.listPytestTests().filter((t) => t.http).map((t) => t.id);
    if (!files.length) run.skip('Service IA (pytest)', 'aucun test FastAPI');
    else suites.record(run, 'Service IA (pytest)', await suites.runPytest('integration_ai', files));
  }

  if (wants('--db')) await realDatabase(run);
});
