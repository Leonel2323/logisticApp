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
      'POST /containers/:id/mark-processed',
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
      'GET /fuel/stats',
      'GET /fuel/stats/vehicle/:vehicleId',
      'GET /fuel/anomalies',
      'GET /fuel/stations',
      'GET /fuel/export',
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
    '/audit-logs': 'audit',
    '/bookings': 'bookings',
    '/containers': 'containers',
    '/imports': 'imports',
    '/clients': 'clients',
    '/vehicles': 'vehicles',
    '/drivers': 'drivers',
    '/fuel': 'fuel',
    '/sales': 'sales',
    '/cash-transactions': 'cash',
    '/expenses': 'expenses',
    '/container-movements': 'movements',
    '/chart-of-accounts': 'accounts',
    '/chat-embeddings': 'embeddings',
  };
  const ACTIONS = { GET: 'read', POST: 'create', PUT: 'update', PATCH: 'update', DELETE: 'delete' };
  const SPECIAL = {
    'POST /containers/:id/mark-processed': 'containers:process',
    'POST /containers/:id/cancel-processing': 'containers:unprocess',
    'POST /cash-transactions/:id/reverse': 'cash:reverse',
    'POST /users/:id/reset-password': 'users:update',
    'POST /vehicles/:id/assign-driver': 'vehicles:assign',
    'POST /vehicles/:id/unassign-driver': 'vehicles:assign',
    'POST /vehicles/:id/end-mission': 'vehicles:end_mission',
    'POST /vehicles/:id/maintenance': 'vehicles:update',
    'POST /vehicles/:id/end-maintenance': 'vehicles:update',
    'POST /vehicles/:id/attach-to-tractor': 'vehicles:update',
    'POST /drivers/:id/assign-vehicle': 'drivers:assign',
    'POST /drivers/:id/unassign-vehicle': 'drivers:assign',
    'GET /fuel/anomalies': 'fuel:anomalies',
    // Page d'import : une seule permission pour lire l'historique, téléverser, partager ou supprimer.
    'GET /imports/files': 'imports:create',
    'GET /imports/files/stats': 'imports:create',
    'GET /imports/recipients': 'imports:create',
    'GET /imports/files/:id': 'imports:create',
    'GET /imports/files/:id/download': 'imports:create',
    'DELETE /imports/files/:id/shares/:userId': 'imports:create',
    'DELETE /imports/files/:id': 'imports:create',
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
