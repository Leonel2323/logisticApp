#!/usr/bin/env node
/**
 * TESTS DE BOUT EN BOUT — parcours réels d'un utilisateur dans le navigateur (Chromium), à travers toute la
 * chaîne : interface React (Vite) → API Express → base PostgreSQL de test.
 *   - accès protégé sans session → page de connexion ;
 *   - connexion refusée (mauvais mot de passe) avec message en français, puis connexion réussie ;
 *   - création d'un client par le formulaire → fiche du client ; recherche dans la liste ;
 *   - déconnexion → retour à la connexion, pages protégées de nouveau inaccessibles ;
 *   - un lecteur (viewer) ne voit pas le formulaire de création ;
 *   - console du navigateur sans erreur pendant tout le parcours (exigence du projet).
 * Prérequis : Playwright (test/package.json), base de test. Backend et frontend sont démarrés par le script.
 * Lancement : node test/test_end_to_end.js [--headed] [--verbose]
 */
const assert = require('node:assert/strict');
const { main, skip } = require('./lib/report');
const testDb = require('./lib/testDb');
const { startBackend, startFrontend, roleTokens, roleEmail, runSuffix } = require('./lib/services');
const browserLib = require('./lib/browser');

main('END-TO-END TEST RESULTS', 'end_to_end', async (run) => {
  run.section('Prérequis');
  let config;
  try {
    browserLib.loadPlaywright();
    config = await testDb.requireTestDb();
  } catch (err) {
    run.skip('Bout en bout (navigateur)', err.message);
    return;
  }
  let backend;
  let frontend;
  let browser;
  try {
    backend = await startBackend({ databaseUrl: config.databaseUrl });
    await roleTokens(backend.api, config); // comptes de test des rôles (base de test)
    frontend = await startFrontend({ api: backend.api });
    browser = await browserLib.launch();
  } catch (err) {
    if (err.name === 'SkipError') run.skip('Navigateur', err.message);
    else run.error('Démarrage du backend, du frontend ou du navigateur', err.message);
    if (frontend) await frontend.stop();
    if (backend) await backend.stop();
    return;
  }
  run.note(`Application : ${frontend.baseUrl} → API ${backend.api} → ${config.target}`);
  const base = frontend.baseUrl;
  const suffix = runSuffix();
  const clientName = `CLIENT E2E ${suffix}`;

  try {
    const { page, context, consoleErrors } = await browserLib.newPage(browser);
    let loggedIn = false;
    let created = false;

    run.section('Parcours de l’administrateur');
    await run.check('Page protégée sans session (/clients) → redirection vers /login', async () => {
      await page.goto(`${base}/clients`);
      await page.waitForURL(/\/login/, { timeout: 15000 });
    });

    await run.check('Mauvais mot de passe → message d’erreur en français, on reste sur /login', async () => {
      await page.locator('#email').fill(config.adminEmail);
      await page.locator('input[type="password"]').first().fill('mauvais-mot-de-passe');
      await page.locator('button[type="submit"]').click();
      await page.getByText(/incorrect/i).first().waitFor({ timeout: 10000 });
      assert.match(page.url(), /\/login/);
    });

    // Toujours sur le formulaire ouvert par la redirection depuis /clients : la connexion doit y ramener.
    await run.check('Connexion de l’administrateur de test → retour à la page demandée avant la connexion (/clients)', async () => {
      const landed = await browserLib.uiLogin(page, base, config.adminEmail, config.adminPassword, { navigate: false });
      loggedIn = true;
      assert.equal(landed, '/clients', `page ouverte après la connexion : ${landed}`);
      return `page ouverte : ${landed}`;
    });

    await run.check(`Créer le client « ${clientName} » par le formulaire → fiche du client`, async () => {
      if (!loggedIn) skip('connexion impossible (test précédent)');
      await page.goto(`${base}/clients/new`);
      await page.locator('input[name="name"]').fill(clientName);
      // Catégorie obligatoire (ClientForm) : première vraie option, après « Choisir une catégorie ».
      await page.locator('select[name="type"]').selectOption({ index: 1 });
      await page.getByRole('button', { name: 'Créer le client' }).click();
      try {
        await page.waitForURL(/\/clients\/\d+$/, { timeout: 15000 });
      } catch (err) {
        // Formulaire resté affiché : on montre les erreurs visibles plutôt qu'un simple délai dépassé.
        const shown = await page.locator('[role="alert"], [aria-invalid="true"]').allInnerTexts().catch(() => []);
        throw new Error(`pas de fiche ouverte après « Créer le client » ; erreurs affichées : ${shown.filter(Boolean).join(' | ') || 'aucune'} (${err.message.split('\n')[0]})`);
      }
      await page.getByText(clientName).first().waitFor({ timeout: 10000 });
      created = true;
      return page.url().replace(base, '');
    });

    await run.check('Rechercher le client dans la liste → il apparaît', async () => {
      if (!created) skip('client non créé (test précédent)');
      await page.goto(`${base}/clients?search=${encodeURIComponent(suffix)}`);
      await page.getByText(clientName).first().waitFor({ timeout: 15000 });
    });

    await run.check('Se déconnecter → page de connexion ; /clients de nouveau inaccessible', async () => {
      if (!loggedIn) skip('connexion impossible (test précédent)');
      await page.goto(`${base}/dashboard`);
      await page.getByRole('button', { name: /Se déconnecter|Déconnexion/ }).first().click();
      await page.waitForURL(/\/login/, { timeout: 15000 });
      await page.goto(`${base}/clients`);
      await page.waitForURL(/\/login/, { timeout: 15000 });
    });

    await run.check('Console du navigateur sans erreur pendant le parcours', async () => {
      // Les refus attendus (401 du mauvais mot de passe) apparaissent dans la console comme « Failed to load resource ».
      const unexpected = consoleErrors.filter((text) => !/status of 401/.test(text));
      assert.deepEqual(unexpected, [], `${unexpected.length} erreur(s) :\n${unexpected.slice(0, 10).join('\n')}`);
    });
    await context.close();

    run.section('Parcours d’un lecteur (viewer)');
    const viewer = await browserLib.newPage(browser);
    await run.check('viewer : connexion, puis /clients/new → aucun formulaire de création', async () => {
      await browserLib.uiLogin(viewer.page, base, roleEmail('viewer'), config.rolePassword);
      await viewer.page.goto(`${base}/clients/new`);
      await viewer.page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
      assert.equal(await viewer.page.locator('input[name="name"]').count(), 0, 'le formulaire de création est affiché à un lecteur');
      assert.equal(await viewer.page.getByRole('button', { name: 'Créer le client' }).count(), 0);
    });
    await viewer.context.close();
  } finally {
    await browser.close();
    await frontend.stop();
    await backend.stop();
  }
});
