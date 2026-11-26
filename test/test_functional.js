#!/usr/bin/env node
/**
 * TESTS FONCTIONNELS — les exigences métier, vérifiées en boîte noire par l'API réelle (backend démarré sur la
 * base de test), avec des valeurs attendues calculées À LA MAIN, indépendamment du code :
 *   - Clients : création (code généré), lecture, modification partielle, téléphone en E.164, unicité du nom,
 *     recherche, suppression.
 *   - Bookings : statut calculé « en_cours » / « retard » selon la date de fin (heure de Douala).
 *   - Facturation : Prestations TTC + Débours − Provisions = Net à payer, TVA 19,25 % (17,5 % + 10 % de CAC,
 *     Code général des impôts) arrondie une fois sur le total HT ; montant d'une prestation non saisissable.
 *   - Rôles : chaque rôle fait ce que la matrice des permissions lui permet, et rien d'autre.
 * Les données créées restent dans la base de test (noms suffixés par l'heure) : « setup_test_db.js --reset »
 * repart de zéro.
 * Lancement : node test/test_functional.js [--verbose]
 */
const assert = require('node:assert/strict');
const { main, skip } = require('./lib/report');
const testDb = require('./lib/testDb');
const { startBackend, request, roleTokens, runSuffix, doualaDate } = require('./lib/services');

// Référence indépendante : 1 234 567 F HT × 19,25 % = 237 654,147 5 → 237 654 F (arrondi au franc).
const HT = 1234567;
const EXPECTED = { vat: 237654, ttc: 1472221, net: 1472221 };

main('FUNCTIONAL TEST RESULTS', 'functional', async (run) => {
  run.section('Prérequis');
  let config;
  try {
    config = await testDb.requireTestDb();
  } catch (err) {
    run.skip('Base de test', err.message);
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
  let tokens;
  try {
    await run.check('Comptes de test des 4 rôles (admin, supervisor, operator, viewer)', async () => {
      tokens = await roleTokens(api, config);
      return Object.keys(tokens).join(', ');
    });
    if (!tokens) return;
    const admin = tokens.admin;
    const state = {};
    const need = (key) => {
      if (state[key] === undefined) skip(`dépend d’un test précédent en échec (${key})`);
      return state[key];
    };

    run.section('Clients');
    const clientName = `CLIENT TEST FONCTIONNEL ${suffix}`;
    await run.check('Créer un client avec son seul nom → 201, code client généré', async () => {
      const res = await request(api, 'POST', '/clients', { token: admin, body: { name: clientName } });
      assert.equal(res.status, 201, `HTTP ${res.status} : ${res.body?.error}`);
      assert.equal(res.body.data.name, clientName);
      assert.ok(res.body.data.code && res.body.data.code.length >= 2, 'code client absent');
      state.clientId = res.body.data.id;
      return `code ${res.body.data.code}`;
    });

    await run.check('Créer un client sans nom → 400, message en français sur le nom', async () => {
      const res = await request(api, 'POST', '/clients', { token: admin, body: {} });
      assert.equal(res.status, 400);
      assert.match(res.body.error, /nom/i);
    });

    await run.check('Créer un second client du même nom → refusé (nom unique)', async () => {
      need('clientId');
      const res = await request(api, 'POST', '/clients', { token: admin, body: { name: clientName } });
      assert.ok([400, 409].includes(res.status), `HTTP ${res.status} au lieu de 400/409`);
    });

    const localPhone = `69${suffix.slice(-7)}`;
    await run.check(`Modifier le téléphone (« ${localPhone} ») → enregistré au format E.164 (+237…)`, async () => {
      const id = need('clientId');
      const res = await request(api, 'PUT', `/clients/${id}`, { token: admin, body: { phone: localPhone } });
      assert.equal(res.status, 200, `HTTP ${res.status} : ${res.body?.error}`);
      assert.equal(res.body.data.phone, `+237${localPhone}`);
      assert.equal(res.body.data.name, clientName, 'modification partielle : le nom ne doit pas changer');
    });

    await run.check('Rechercher le client par son nom → trouvé', async () => {
      need('clientId');
      const res = await request(api, 'GET', `/clients?search=${encodeURIComponent(suffix)}`, { token: admin });
      assert.equal(res.status, 200);
      assert.ok(res.body.data.clients.some((c) => c.id === state.clientId));
    });

    await run.check('Lire un client inexistant → 404', async () => {
      const res = await request(api, 'GET', '/clients/2147483000', { token: admin });
      assert.equal(res.status, 404);
    });

    run.section('Bookings — statut calculé (heure de Douala)');
    const bookingBody = (number, start, end) => ({
      booking_number: number,
      shipping_company: 'ARMATEUR TEST',
      client_id: state.clientId,
      start_date: start,
      end_date: end,
      planned_quantity: 3,
    });

    await run.check('Booking avec conteneurs à enlever et date de fin future → « en_cours »', async () => {
      need('clientId');
      const res = await request(api, 'POST', '/bookings', { token: admin, body: bookingBody(`BKF${suffix}`, doualaDate(-5), doualaDate(30)) });
      assert.equal(res.status, 201, `HTTP ${res.status} : ${res.body?.error}`);
      assert.equal(res.body.data.status, 'en_cours');
      state.bookingId = res.body.data.id;
    });

    await run.check('Booking avec conteneurs à enlever et date de fin passée → « retard »', async () => {
      need('clientId');
      const res = await request(api, 'POST', '/bookings', { token: admin, body: bookingBody(`BKR${suffix}`, doualaDate(-30), doualaDate(-1)) });
      assert.equal(res.status, 201, `HTTP ${res.status} : ${res.body?.error}`);
      assert.equal(res.body.data.status, 'retard');
    });

    await run.check('Booking avec date de fin avant la date de début → 400', async () => {
      need('clientId');
      const res = await request(api, 'POST', '/bookings', { token: admin, body: bookingBody(`BKX${suffix}`, doualaDate(0), doualaDate(-1)) });
      assert.equal(res.status, 400);
    });

    await run.check('L’auteur d’un booking ne se saisit pas (created_by refusé)', async () => {
      need('clientId');
      const res = await request(api, 'POST', '/bookings', { token: admin, body: { ...bookingBody(`BKY${suffix}`, doualaDate(0), doualaDate(5)), created_by: 1 } });
      assert.equal(res.status, 400);
    });

    run.section('Facturation — formule et TVA (valeurs calculées à la main)');
    await run.check('TVA en vigueur : 17,5 % + 10 % de centimes additionnels = 19,25 %', async () => {
      const res = await request(api, 'GET', '/settings', { token: admin });
      assert.equal(res.status, 200, `HTTP ${res.status} : ${res.body?.error}`);
      const vat = res.body.data.vat?.value;
      assert.ok(vat, 'paramètre TVA absent');
      assert.equal(vat.base_rate_bp, 1750, 'taux de base attendu : 17,5 %');
      assert.equal(vat.additional_pct, 10, 'centimes additionnels attendus : 10 %');
    });

    await run.check('Ouvrir un dossier (DEB) pour le client → 201, numéro DEB attribué', async () => {
      const clientId = need('clientId');
      const res = await request(api, 'POST', '/billing-files', { token: admin, body: { client_id: clientId } });
      assert.equal(res.status, 201, `HTTP ${res.status} : ${res.body?.error}`);
      state.fileId = res.body.data.id;
      assert.match(String(res.body.data.number), /^DEB\d{7}$/);
      return res.body.data.number;
    });

    await run.check('Trouver une prestation active au catalogue', async () => {
      const res = await request(api, 'GET', '/billing-items?nature=prestation&active=true&limit=100', { token: admin });
      assert.equal(res.status, 200, `HTTP ${res.status} : ${res.body?.error}`);
      const item = res.body.data.billing_items.find((i) => i.nature === 'prestation' && i.active);
      assert.ok(item, 'aucune prestation active dans le catalogue de la base de test');
      state.itemId = item.id;
      return item.label;
    });

    await run.check('Une prestation dont on saisit le montant est refusée (montant = quantité × prix)', async () => {
      const fileId = need('fileId');
      const res = await request(api, 'POST', `/billing-files/${fileId}/lines`, { token: admin, body: { item_id: need('itemId'), quantity: 1, unit_price: 1000, actual_amount: 5000 } });
      assert.equal(res.status, 400);
      assert.match(res.body.error, /calculé/);
    });

    await run.check(`Ajouter une prestation de ${HT.toLocaleString('fr-FR')} F HT`, async () => {
      const fileId = need('fileId');
      const res = await request(api, 'POST', `/billing-files/${fileId}/lines`, { token: admin, body: { item_id: need('itemId'), quantity: 1, unit_price: HT } });
      assert.ok([200, 201].includes(res.status), `HTTP ${res.status} : ${res.body?.error}`);
      state.lineAdded = true;
    });

    await run.check(`Aperçu de facture : TVA ${EXPECTED.vat.toLocaleString('fr-FR')} F, TTC ${EXPECTED.ttc.toLocaleString('fr-FR')} F, net à payer ${EXPECTED.net.toLocaleString('fr-FR')} F`, async () => {
      need('lineAdded');
      const res = await request(api, 'GET', `/billing-files/${state.fileId}/invoice-preview`, { token: admin });
      assert.equal(res.status, 200, `HTTP ${res.status} : ${res.body?.error}`);
      const { totals } = res.body.data;
      assert.equal(Number(totals.prestations_ht), HT);
      assert.equal(Number(totals.vat_amount), EXPECTED.vat);
      assert.equal(Number(totals.prestations_ttc), EXPECTED.ttc);
      assert.equal(Number(totals.debours), 0);
      assert.equal(Number(totals.provisions), 0);
      assert.equal(Number(totals.net_to_pay), EXPECTED.net);
      assert.equal(Number(totals.gross_total) - Number(totals.provisions), Number(totals.net_to_pay), 'formule : total − provisions = net');
    });

    run.section('Rôles et permissions (matrice de config/permissions.js)');
    const expectStatus = async (role, method, url, body, expected) => {
      const res = await request(api, method, url, { token: tokens[role], body });
      assert.equal(res.status, expected, `${role} ${method} ${url} : HTTP ${res.status} au lieu de ${expected} (${res.body?.error || ''})`);
    };
    await run.check('viewer : lit les clients (200)', () => expectStatus('viewer', 'GET', '/clients', undefined, 200));
    await run.check('viewer : ne crée pas de client (403)', () => expectStatus('viewer', 'POST', '/clients', { name: `VIEWER ${suffix}` }, 403));
    await run.check('operator : ne crée pas de client (403)', () => expectStatus('operator', 'POST', '/clients', { name: `OPERATOR ${suffix}` }, 403));
    await run.check('supervisor : crée un client (201)', () => expectStatus('supervisor', 'POST', '/clients', { name: `SUPERVISOR ${suffix}` }, 201));
    await run.check('supervisor : ne crée pas de compte utilisateur (403, réservé à l’admin)', () =>
      expectStatus('supervisor', 'POST', '/users', { full_name: 'Essai refusé', email: `refus.${suffix}@example.com`, role: 'viewer', temporary_password: 'MotDePasseRefuse1' }, 403)
    );
    await run.check('operator : n’accède pas à l’aperçu de facture (403, invoices:issue)', async () => {
      const fileId = need('fileId');
      await expectStatus('operator', 'GET', `/billing-files/${fileId}/invoice-preview`, undefined, 403);
    });
    await run.check('operator : ne lit pas la caisse (403) ; viewer : la lit (200)', async () => {
      await expectStatus('operator', 'GET', '/cash-transactions', undefined, 403);
      await expectStatus('viewer', 'GET', '/cash-transactions', undefined, 200);
    });

    run.section('Suppression');
    await run.check('Supprimer le client sans booking créé par le supervisor → refusé au supervisor (403), accepté à l’admin (204)', async () => {
      const created = await request(api, 'POST', '/clients', { token: admin, body: { name: `A SUPPRIMER ${suffix}` } });
      assert.equal(created.status, 201);
      await expectStatus('supervisor', 'DELETE', `/clients/${created.body.data.id}`, undefined, 403);
      await expectStatus('admin', 'DELETE', `/clients/${created.body.data.id}`, undefined, 204);
      await expectStatus('admin', 'GET', `/clients/${created.body.data.id}`, undefined, 404);
    });
  } finally {
    await backend.stop();
  }
});
