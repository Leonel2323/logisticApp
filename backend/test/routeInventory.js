// Inventaire des routes montées sous /api, partagé par les tests de sécurité.
// Hors de src/ : ni compté dans la couverture, ni exécuté comme suite de tests.
const routes = require('../src/routes');
const { authenticate } = require('../src/middlewares/authMiddleware');

// Routes publiques (aucun token).
const PUBLIC = [
  'GET /health',
  // Contrôle de l'hébergeur : la base répond-elle ? Aucun détail technique dans la réponse.
  'GET /health/ready',
  'POST /auth/login',
  // Bon de sortie : lien de partage (jeton de 256 bits) et vérification du QR ; débit limité par IP.
  'GET /public/exit-documents/:token',
  'GET /public/exit-documents/:token/pdf',
  'GET /public/exit-documents/verify/:number/:code',
  // Facture : vérification du QR (numéro + code de 12 caractères) ; débit limité par IP.
  'GET /public/invoices/verify/:number/:code',
];
// Routes ouvertes à tout utilisateur connecté, sans permission particulière.
// Notifications : chaque source y est filtrée par sa propre permission (notificationService).
// Brouillons : ceux du compte seulement, pour les formulaires qu'il peut utiliser (draftService).
const AUTHENTICATED_ONLY = [
  'GET /auth/me',
  'PATCH /auth/me',
  'POST /auth/logout',
  'POST /auth/change-password',
  'GET /notifications',
  'POST /notifications/read',
  'POST /notifications/read-all',
  'GET /drafts',
  'GET /drafts/:id',
  'POST /drafts',
  'PUT /drafts/:id',
  'DELETE /drafts/:id',
  // Mes téléchargements : ses propres exports ; la permission du module est vérifiée par le service.
  'GET /exports',
  'POST /exports',
  'GET /exports/:id/file',
  'POST /exports/:id/refresh',
  'PATCH /exports/:id',
  'DELETE /exports/:id',
];

function mountPath(layer) {
  // Express 4 : /^\/clients\/?(?=\/|$)/i → "/clients"
  const match = layer.regexp.source.match(/^\^\\\/(.*?)\\\/\?\(\?=/);
  return match ? `/${match[1].replace(/\\/g, '')}` : '';
}

/**
 * Toutes les routes : { key: "POST /clients", method, path, handlers, routerAuth }.
 * routerAuth : authenticate posé au niveau du routeur (router.use).
 */
function collectRoutes() {
  const found = [];
  for (const layer of routes.stack) {
    if (layer.route) {
      for (const method of Object.keys(layer.route.methods)) {
        const upper = method.toUpperCase();
        found.push({ key: `${upper} ${layer.route.path}`, method: upper, path: layer.route.path, handlers: layer.route.stack, routerAuth: false });
      }
      continue;
    }
    if (layer.name !== 'router') continue;
    const prefix = mountPath(layer);
    let routerAuth = false;
    for (const inner of layer.handle.stack) {
      if (!inner.route && inner.handle === authenticate) routerAuth = true;
      if (!inner.route) continue;
      for (const method of Object.keys(inner.route.methods)) {
        const upper = method.toUpperCase();
        const path = `${prefix}${inner.route.path === '/' ? '' : inner.route.path}`;
        found.push({ key: `${upper} ${path}`, method: upper, path, handlers: inner.route.stack, routerAuth });
      }
    }
  }
  return found;
}

/** Routes qui exigent une permission (ni publiques, ni seulement authentifiées). */
function guardedRoutes() {
  return collectRoutes().filter(({ key }) => !PUBLIC.includes(key) && !AUTHENTICATED_ONLY.includes(key));
}

module.exports = { PUBLIC, AUTHENTICATED_ONLY, collectRoutes, guardedRoutes };
