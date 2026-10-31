// Refus par défaut : parcourt toutes les routes montées sous /api et vérifie que
// chacune exige une authentification ET une permission, sauf une courte liste
// d'exceptions explicites. Une nouvelle route oubliée fait échouer ce test.
jest.mock('../../config/db', () => jest.fn());

const { authenticate } = require('../../middlewares/authMiddleware');
const { PUBLIC, AUTHENTICATED_ONLY, collectRoutes } = require('../../../test/routeInventory');

const all = collectRoutes();
const guarded = all.filter(({ key }) => !PUBLIC.includes(key) && !AUTHENTICATED_ONLY.includes(key));

describe('protection des routes', () => {
  it('finds the routes of every resource (sanity check of the walker)', () => {
    const keys = all.map(({ key }) => key);
    expect(keys).toEqual(expect.arrayContaining([
      'GET /health',
      'POST /auth/login',
      'POST /clients',
      'POST /cash-transactions/:id/reverse',
      'GET /cash-transactions/balance',
      'POST /containers/:id/exit',
      'POST /containers/:id/return',
      'POST /containers/:id/mark-treated',
      'POST /containers/:id/cancel-exit',
      'GET /containers/:id/exit-documents',
      'GET /containers/:id/movements/:movementId',
      'GET /containers/:id/history/pdf',
      'GET /exit-documents/:id/pdf',
      'POST /exit-documents/:id/links',
      'GET /public/exit-documents/:token',
      'POST /imports/excel',
      'GET /users',
      'POST /users',
      'PATCH /users/:id',
      'POST /users/:id/reset-password',
      'POST /auth/change-password',
      'GET /bookings/stats',
      'GET /containers/stats',
      'GET /clients/stats',
      'GET /vehicles/stats',
      'GET /vehicles/:id/missions',
      'POST /vehicles/:id/assign-driver',
      'POST /vehicles/:id/unassign-driver',
      'GET /drivers/stats',
      'GET /drivers/expiring-permits',
      'GET /drivers/expired-permits',
      'GET /drivers/:id/missions',
      'POST /drivers/:id/assign-vehicle',
      'POST /drivers/:id/unassign-vehicle',
      'POST /drivers/:id/deactivate',
      'POST /drivers/:id/reactivate',
      'GET /dashboard/stats',
      'GET /dashboard/charts',
      'GET /dashboard/alerts',
      'GET /dashboard/activity',
    ]));
    expect(all.length).toBeGreaterThan(60);
  });

  it('exposes no public signup route', () => {
    expect(all.map(({ key }) => key)).not.toContain('POST /auth/register');
  });

  it.each(guarded.map(({ key }) => key))('%s requires authentication', (key) => {
    const route = guarded.find((r) => r.key === key);
    const authenticated = route.routerAuth || route.handlers.some((layer) => layer.handle === authenticate);
    expect(authenticated).toBe(true);
  });

  it.each(guarded.map(({ key }) => key))('%s requires a declared permission', (key) => {
    const route = guarded.find((r) => r.key === key);
    const permissions = route.handlers.map((layer) => layer.handle.permission).filter(Boolean);
    expect(permissions).toHaveLength(1);
  });

  // Permission attendue, déduite de la ressource et de la méthode HTTP.
  const RESOURCES = {
    '/users': 'users',
    '/dashboard': 'dashboard',
    '/audit-logs': 'audit',
    '/bookings': 'bookings',
    '/containers': 'containers',
    '/exit-documents': 'containers',
    '/imports': 'imports',
    '/clients': 'clients',
    '/vehicles': 'vehicles',
    '/drivers': 'drivers',
    '/sales': 'sales',
    '/cash-transactions': 'cash',
    '/expenses': 'expenses',
    '/container-movements': 'movements',
    '/chart-of-accounts': 'accounts',
    '/chat-embeddings': 'embeddings',
    '/settings': 'settings',
    '/third-parties': 'third_parties',
    '/billing-items': 'billing_items',
    '/billing-files': 'billing',
    '/invoices': 'invoices',
    '/receipts': 'receipts',
    '/assistant': 'assistant',
  };
  const ACTIONS = { GET: 'read', POST: 'create', PUT: 'update', PATCH: 'update', DELETE: 'delete' };
  const SPECIAL = {
    'POST /containers/:id/exit': 'containers:process',
    'POST /containers/:id/return': 'containers:process',
    'POST /containers/:id/mark-treated': 'containers:process',
    'POST /containers/:id/cancel-exit': 'containers:unprocess',
    // Bons de sortie : lire = lire les conteneurs ; partager ou révoquer un lien = les traiter.
    'GET /exit-documents/:id/links': 'containers:process',
    'POST /exit-documents/:id/links': 'containers:process',
    'DELETE /exit-documents/:id/links/:linkId': 'containers:process',
    'POST /containers/:id/cancel-processing': 'containers:unprocess',
    'POST /cash-transactions/:id/reverse': 'cash:reverse',
    // Dossiers DEB : annulation motivée (responsables) ; les lignes s'écrivent comme une modification du dossier.
    'POST /billing-files/:id/cancel': 'billing:cancel',
    'POST /billing-files/:id/lines': 'billing:update',
    'PUT /billing-files/:id/lines/:lineId': 'billing:update',
    'DELETE /billing-files/:id/lines/:lineId': 'billing:update',
    // Factures : l'aperçu et l'émission partent du dossier (responsables) ; l'annulation est réservée à l'admin.
    'GET /billing-files/:id/invoice-preview': 'invoices:issue',
    'POST /billing-files/:id/invoices': 'invoices:issue',
    'POST /invoices/:id/cancel': 'invoices:cancel',
    // Encaissements : saisis depuis le dossier (responsables), annulés avec un motif par l'admin seul.
    'POST /billing-files/:id/receipts': 'receipts:create',
    'POST /receipts/:id/reverse': 'receipts:reverse',
    // Paramètres en ajout seul : publier une version est une modification, jamais une création.
    'POST /settings/:key': 'settings:update',
    'POST /users/:id/reset-password': 'users:update',
    'POST /vehicles/:id/assign-driver': 'vehicles:assign',
    'POST /vehicles/:id/unassign-driver': 'vehicles:assign',
    'POST /vehicles/:id/end-mission': 'vehicles:end_mission',
    'POST /vehicles/:id/maintenance': 'vehicles:update',
    'POST /vehicles/:id/end-maintenance': 'vehicles:update',
    'POST /vehicles/:id/attach-to-tractor': 'vehicles:update',
    'POST /drivers/:id/assign-vehicle': 'drivers:assign',
    'POST /drivers/:id/unassign-vehicle': 'drivers:assign',
    // Mise hors service (motif tracé) et remise en service : comme une modification de la fiche.
    'POST /drivers/:id/deactivate': 'drivers:update',
    'POST /drivers/:id/reactivate': 'drivers:update',
    // Page d'import : une seule permission pour lire l'historique, téléverser, partager ou supprimer.
    'GET /imports/files': 'imports:create',
    'GET /imports/files/stats': 'imports:create',
    'GET /imports/recipients': 'imports:create',
    'GET /imports/files/:id': 'imports:create',
    'GET /imports/files/:id/download': 'imports:create',
    'DELETE /imports/files/:id/shares/:userId': 'imports:create',
    'DELETE /imports/files/:id': 'imports:create',
    // Assistant de consultation : lecture seule des données métier. Poser une question (POST) ou effacer son
    // propre historique (DELETE) n'écrit aucune donnée métier : une seule permission de lecture.
    'POST /assistant/messages': 'assistant:read',
    'POST /assistant/quick': 'assistant:read',
    'DELETE /assistant/conversations': 'assistant:read',
    'DELETE /assistant/conversations/:id': 'assistant:read',
  };

  function expectedPermission(key) {
    if (SPECIAL[key]) return SPECIAL[key];
    const [method, path] = key.split(' ');
    const prefix = Object.keys(RESOURCES).find((p) => path === p || path.startsWith(`${p}/`));
    return prefix ? `${RESOURCES[prefix]}:${ACTIONS[method]}` : undefined;
  }

  it.each(guarded.map(({ key }) => key))('%s requires the permission matching its resource and action', (key) => {
    const route = guarded.find((r) => r.key === key);
    const [permission] = route.handlers.map((layer) => layer.handle.permission).filter(Boolean);
    expect(permission).toBe(expectedPermission(key));
  });

  it('checks the permission before validating or reading the payload (403 before 400)', () => {
    for (const route of guarded) {
      const names = route.handlers.map((layer) => (layer.handle.permission ? 'permission' : layer.handle.name));
      const index = names.indexOf('permission');
      expect({ route: route.key, before: names.slice(0, index) }).toEqual({ route: route.key, before: [] });
    }
  });

  it('the documented exceptions still exist (no stale entry hiding a removed route)', () => {
    const keys = all.map(({ key }) => key);
    [...PUBLIC, ...AUTHENTICATED_ONLY].forEach((key) => expect(keys).toContain(key));
  });
});
