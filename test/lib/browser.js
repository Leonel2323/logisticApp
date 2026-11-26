// Navigateur réel (Chromium piloté par Playwright) pour les tests de bout en bout et d'accessibilité.
// Playwright et axe-core sont des dépendances du dossier test/ uniquement (test/package.json) : sans
// « npm install » dans test/, ces tests sont SKIP avec la commande à lancer.
const { skip } = require('./report');

function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    skip('Playwright non installé : dans test/, lancer « npm install » puis « npx playwright install chromium »');
  }
  return null;
}

function loadAxe() {
  try {
    return require('@axe-core/playwright').default;
  } catch {
    skip('axe-core non installé : dans test/, lancer « npm install »');
  }
  return null;
}

async function launch() {
  const { chromium } = loadPlaywright();
  try {
    return await chromium.launch({ headless: !process.argv.includes('--headed') });
  } catch (err) {
    if (/Executable doesn't exist|playwright install/i.test(err.message)) {
      skip('Chromium de Playwright absent : dans test/, lancer « npx playwright install chromium »');
    }
    throw err;
  }
}

/** Page neuve qui garde les erreurs de console et les exceptions de la page. */
async function newPage(browser, { viewport = { width: 1440, height: 900 } } = {}) {
  const context = await browser.newContext({ viewport, locale: 'fr-FR', timezoneId: 'Africa/Douala' });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(`exception : ${err.message}`));
  return { context, page, consoleErrors };
}

/**
 * Connexion par le vrai formulaire. Après la connexion, l'application ouvre la page demandée avant la
 * redirection vers /login (Login.jsx : location.state.from), sinon le tableau de bord : on attend donc
 * simplement la sortie de /login. `navigate: false` remplit le formulaire déjà affiché (page demandée conservée).
 * @returns {Promise<string>} chemin ouvert après la connexion
 */
async function uiLogin(page, baseUrl, email, password, { navigate = true } = {}) {
  if (navigate) await page.goto(`${baseUrl}/login`);
  await page.locator('#email').fill(email);
  await page.locator('input[type="password"]').first().fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20000 });
  return new URL(page.url()).pathname;
}

module.exports = { loadPlaywright, loadAxe, launch, newPage, uiLogin };
