#!/usr/bin/env node
/**
 * TESTS D'ACCESSIBILITÉ — WCAG 2.2 niveau AA (exigence du projet, CLAUDE.md), dans un vrai navigateur.
 *   1. Analyse automatique axe-core de chaque page principale (connexion, tableau de bord, clients, bookings,
 *      conteneurs, véhicules, chauffeurs, facturation, profil) : FAIL si une violation d'un impact listé dans
 *      test/config/thresholds.json (failOnImpacts) est trouvée ; les autres sont listées. Pointeur hors de la page
 *      pendant l'analyse ; puis, sur chaque liste, une ligne survolée exprès (contrastes à l'état de survol).
 *   2. Contrôles ciblés : langue de la page, titre, navigation au clavier avec focus visible (2.4.7),
 *      affichage sans défilement horizontal à 320 px (1.4.10, Reflow).
 * L'analyse automatique ne couvre qu'une partie des critères WCAG : la liste de contrôle manuelle de
 * test/README.md (lecteur d'écran NVDA, zoom 200 %…) la complète.
 * Prérequis : Playwright (test/package.json), base de test. Backend et frontend sont démarrés par le script.
 * Lancement : node test/test_accessibility.js [--headed] [--verbose]
 */
const assert = require('node:assert/strict');
const { main } = require('./lib/report');
const testDb = require('./lib/testDb');
const { startBackend, startFrontend } = require('./lib/services');
const browserLib = require('./lib/browser');
const { axeTags, failOnImpacts, reflowWidthPx } = require('./config/thresholds.json').accessibility;

const PAGES = [
  { name: 'Tableau de bord', path: '/dashboard' },
  { name: 'Liste des clients', path: '/clients' },
  { name: 'Formulaire nouveau client', path: '/clients/new' },
  { name: 'Liste des bookings', path: '/bookings' },
  { name: 'Liste des conteneurs', path: '/containers' },
  { name: 'Liste des véhicules', path: '/vehicles' },
  { name: 'Liste des chauffeurs', path: '/drivers' },
  { name: 'Dossiers de facturation', path: '/facturation/dossiers' },
  { name: 'Profil', path: '/profil' },
];

async function audit(AxeBuilder, page, include) {
  const builder = new AxeBuilder({ page }).withTags(axeTags);
  if (include) builder.include(include);
  const results = await builder.analyze();
  const blocking = results.violations.filter((v) => failOnImpacts.includes(v.impact));
  const others = results.violations.filter((v) => !failOnImpacts.includes(v.impact));
  // Détail d'axe (couleurs mesurées et rapport de contraste, par exemple) : indispensable pour corriger.
  const why = (node) => (node?.failureSummary || '').split('\n').slice(1).join(' ').trim();
  const describe = (list) =>
    list
      .map((v) => `${v.impact} · ${v.id} (${v.nodes.length} élément(s)) : ${v.help}\n    ex. ${v.nodes[0]?.target?.join(' ') || ''}${why(v.nodes[0]) ? `\n    ${why(v.nodes[0])}` : ''}`)
      .join('\n');
  assert.equal(blocking.length, 0, `${blocking.length} violation(s) bloquante(s) :\n${describe(blocking)}${others.length ? `\nAutres (non bloquantes) :\n${describe(others)}` : ''}`);
  return others.length ? `${results.passes.length} règles respectées ; ${others.length} remarque(s) mineure(s) : ${others.map((v) => v.id).join(', ')}` : `${results.passes.length} règles respectées, aucune violation`;
}

main('ACCESSIBILITY TEST RESULTS', 'accessibility', async (run) => {
  run.section('Prérequis');
  let AxeBuilder;
  let config;
  try {
    browserLib.loadPlaywright();
    AxeBuilder = browserLib.loadAxe();
    config = await testDb.requireTestDb();
  } catch (err) {
    run.skip('Accessibilité (navigateur)', err.message);
    return;
  }
  let backend;
  let frontend;
  let browser;
  try {
    backend = await startBackend({ databaseUrl: config.databaseUrl });
    frontend = await startFrontend({ api: backend.api });
    browser = await browserLib.launch();
  } catch (err) {
    if (err.name === 'SkipError') run.skip('Navigateur', err.message);
    else run.error('Démarrage du backend, du frontend ou du navigateur', err.message);
    if (frontend) await frontend.stop();
    if (backend) await backend.stop();
    return;
  }
  run.note(`Normes : ${axeTags.join(', ')} · bloquant : ${failOnImpacts.join(', ')}`);
  const base = frontend.baseUrl;
  try {
    const { page, context } = await browserLib.newPage(browser);

    run.section('Page de connexion (sans session)');
    await page.goto(`${base}/login`);
    await page.locator('#email').waitFor();
    await run.check('Connexion — analyse axe-core', () => audit(AxeBuilder, page));
    await run.check('Connexion — langue déclarée (lang="fr") et titre non vide', async () => {
      assert.match((await page.getAttribute('html', 'lang')) || '', /^fr/);
      assert.ok((await page.title()).trim().length > 0, 'titre de page vide');
    });
    await run.check('Connexion — au clavier : e-mail, mot de passe, bouton atteints par Tab, focus visible', async () => {
      const reached = [];
      for (let i = 0; i < 10 && reached.length < 12; i += 1) {
        await page.keyboard.press('Tab');
        reached.push(
          await page.evaluate(() => {
            const el = document.activeElement;
            const style = getComputedStyle(el);
            const visible = (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || (style.boxShadow && style.boxShadow !== 'none');
            return { tag: el.tagName, id: el.id, type: el.getAttribute('type'), visible };
          })
        );
      }
      const email = reached.find((r) => r.id === 'email');
      const password = reached.find((r) => r.type === 'password');
      const submit = reached.find((r) => r.tag === 'BUTTON' && r.type === 'submit');
      assert.ok(email && password && submit, `éléments atteints : ${reached.map((r) => r.id || r.type || r.tag).join(' → ')}`);
      const hidden = [email, password, submit].filter((r) => !r.visible);
      assert.equal(hidden.length, 0, `focus invisible sur : ${hidden.map((r) => r.id || r.type).join(', ')}`);
    });

    run.section('Pages de l’application (administrateur de test connecté)');
    await browserLib.uiLogin(page, base, config.adminEmail, config.adminPassword);
    for (const target of PAGES) {
      await run.check(`${target.name} (${target.path}) — analyse axe-core`, async () => {
        await page.goto(`${base}${target.path}`);
        await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
        await page.locator('main, [role="main"]').first().waitFor({ timeout: 15000 });
        // Souris hors de la page : l'analyse ne dépend pas de l'endroit où le pointeur est resté (bouton de connexion).
        await page.mouse.move(0, 0);
        return audit(AxeBuilder, page);
      });
      // État de survol testé exprès (et non par hasard) : une ligne de données survolée garde ses contrastes.
      const firstRow = page.locator('tbody tr[role="row"]:has(td[data-label])').first();
      if (await firstRow.count()) {
        await run.check(`${target.name} — ligne survolée : contrastes (WCAG 1.4.3)`, async () => {
          await firstRow.evaluate((el) => el.setAttribute('data-a11y-hover', ''));
          await firstRow.hover();
          return audit(AxeBuilder, page, '[data-a11y-hover]');
        });
        await page.mouse.move(0, 0);
        await firstRow.evaluate((el) => el.removeAttribute('data-a11y-hover')).catch(() => {});
      }
    }

    run.section(`Reflow : affichage à ${reflowWidthPx} px de large sans défilement horizontal (WCAG 1.4.10)`);
    await page.setViewportSize({ width: reflowWidthPx, height: 800 });
    for (const target of PAGES.slice(0, 4)) {
      await run.check(`${target.name} à ${reflowWidthPx} px`, async () => {
        await page.goto(`${base}${target.path}`);
        await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
        const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
        assert.ok(scroll <= client + 1, `largeur du contenu ${scroll} px pour ${client} px visibles`);
      });
    }
    await context.close();
  } finally {
    await browser.close();
    await frontend.stop();
    await backend.stop();
  }
});
