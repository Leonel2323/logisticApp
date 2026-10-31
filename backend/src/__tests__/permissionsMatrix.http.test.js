// Matrice des permissions, vérifiée de bout en bout : pour CHAQUE route de l'API et
// CHAQUE profil, une vraie requête HTTP traverse toute la chaîne (token → compte relu
// en base → permission). La matrice attendue est recopiée à la main depuis CLAUDE.md
// (« Rôles et Permissions ») : elle ne doit jamais être générée depuis le code testé.
//
// La base est simulée et lève une erreur : une requête autorisée s'arrête donc plus loin
// (400, 404 ou 500), jamais sur 401/403. Seul le contrôle d'accès est jugé ici.
process.env.JWT_SECRET = 'secret-de-test-uniquement';

jest.mock('../config/db', () => jest.fn(() => {
  throw new Error('Base indisponible dans ce test');
}));
jest.mock('morgan', () => () => (req, res, next) => next());
jest.mock('../models/userModel', () => ({ findById: jest.fn(), findByEmail: jest.fn() }));

const request = require('supertest');
const app = require('../app');
const userModel = require('../models/userModel');
const { generateToken } = require('../services/authService');
const { clearUserCache } = require('../services/currentUserService');
const { guardedRoutes } = require('../../test/routeInventory');

// ─── Matrice attendue (CLAUDE.md) ─────────────────────────────────────────────
// Profils : 4 rôles + un supervisor à qui l'admin a délégué l'import.
const A = 'admin';
const S = 'supervisor';
const SI = 'supervisor+import';
const O = 'operator';
const V = 'viewer';
const PROFILES = [A, S, SI, O, V];
const SUPERVISORS = [S, SI];
const EVERYONE = [A, ...SUPERVISORS, O, V];

// Ressource métier standard : R pour tous, CRU admin/supervisor, D admin.
const MANAGED = { read: EVERYONE, create: [A, ...SUPERVISORS], update: [A, ...SUPERVISORS], delete: [A] };
// Données techniques (hors matrice) : lecture pour tous, écriture admin.
const ADMIN_WRITE = { read: EVERYONE, create: [A], update: [A], delete: [A] };

const MATRIX = {
  // Tableau de bord : lecture seule, pour tous les rôles (les blocs sont filtrés plus loin).
  '/dashboard': { read: EVERYONE },
  // Comptes : lecture admin/supervisor ; création, modification, réinitialisation admin.
  '/users': { read: [A, ...SUPERVISORS], create: [A], update: [A] },
  // Journal d'audit : lecture admin, aucune écriture possible.
  '/audit-logs': { read: [A] },
  '/bookings': MANAGED,
  // Operator : modifie seulement SES conteneurs non traités (contrôle métier, pas de la route) ;
  // il marque traité tout conteneur ; seuls admin et supervisor annulent un traitement.
  '/containers': {
    read: EVERYONE,
    create: [A, ...SUPERVISORS, O],
    update: [A, ...SUPERVISORS, O],
    delete: [A],
    process: [A, ...SUPERVISORS, O],
    unprocess: [A, ...SUPERVISORS],
  },
  // Page d'import (fichiers, historique, partage, suppression) : admin et superviseur avec
  // import délégué, quelle que soit l'action.
  '/imports': { read: [A, SI], create: [A, SI], delete: [A, SI] },
  // Bons de sortie : lire comme les conteneurs ; partager un bon (liens) comme traiter un conteneur.
  '/exit-documents': { read: EVERYONE, process: [A, ...SUPERVISORS, O] },
  '/clients': MANAGED,
  // Affectation / retrait du chauffeur : admin et supervisor (journal d'audit). Fin de mission :
  // aussi l'operator, qui ouvre la mission en traitant le conteneur. Maintenance et rattachement
  // d'une ancienne remorque : comme une modification (admin et supervisor).
  '/vehicles': { ...MANAGED, assign: [A, ...SUPERVISORS], end_mission: [A, ...SUPERVISORS, O] },
  // Affectation / retrait du véhicule d'un chauffeur : admin et supervisor (journal d'audit).
  '/drivers': { ...MANAGED, assign: [A, ...SUPERVISORS] },
  '/sales': MANAGED,
  // Ajout seul : aucune route de modification ni de suppression ; correction par contre-écriture.
  '/cash-transactions': { read: [A, ...SUPERVISORS, V], create: [A, ...SUPERVISORS], reverse: [A, ...SUPERVISORS] },
  '/expenses': { read: [A, ...SUPERVISORS, V], create: [A, ...SUPERVISORS], update: [A, ...SUPERVISORS], delete: [A] },
  // Historique en lecture seule : aucune route d'écriture.
  '/container-movements': { read: EVERYONE },
  '/chart-of-accounts': ADMIN_WRITE,
  '/chat-embeddings': ADMIN_WRITE,
  // Facturation. Paramètres : lus par les responsables ; une nouvelle version (POST) par l'admin seul.
  '/settings': { read: [A, ...SUPERVISORS], update: [A] },
  // Tiers : l'operator les choisit (lecture) mais n'en crée pas.
  '/third-parties': MANAGED,
  // Catalogue : nature et compte engagent la comptabilité, admin seul.
  '/billing-items': ADMIN_WRITE,
  // Dossiers DEB : l'operator ouvre le dossier et saisit ses lignes ; l'annulation (motivée) revient aux
  // responsables ; aucune suppression (numéro DEB attribué). Les lignes s'écrivent comme une modification.
  '/billing-files': {
    read: EVERYONE,
    create: [A, ...SUPERVISORS, O],
    update: [A, ...SUPERVISORS, O],
    cancel: [A, ...SUPERVISORS],
    issue: [A, ...SUPERVISORS],
    receive: [A, ...SUPERVISORS],
  },
  // Factures : lues par tous ; émises (depuis le dossier) par les responsables ; annulées par l'admin seul.
  '/invoices': { read: EVERYONE, cancel: [A] },
  // Encaissements : saisis depuis le dossier par les responsables ; annulés (motif) par l'admin seul.
  '/receipts': { reverse: [A] },
  // Assistant de consultation : lecture seule pour tous (poser une question, lire ou effacer son historique) ;
  // chaque fonction de l'assistant exige ensuite la permission de sa route.
  '/assistant': { read: EVERYONE },
};

const ACTION_BY_METHOD = { GET: 'read', POST: 'create', PUT: 'update', PATCH: 'update', DELETE: 'delete' };

function expectedProfiles({ method, path }) {
  const prefix = Object.keys(MATRIX).find((p) => path === p || path.startsWith(`${p}/`));
  if (!prefix) throw new Error(`Route absente de la matrice attendue : ${method} ${path}`);
  let action = ACTION_BY_METHOD[method];
  // Sortie, retour, traité et liens de partage d'un bon : « traiter » ; annulations : « annuler un traitement ».
  if (/\/containers\/[^/]+\/(exit|return|mark-treated)$/.test(path)) action = 'process';
  if (/\/exit-documents\/[^/]+\/links(\/[^/]+)?$/.test(path)) action = 'process';
  if (path.endsWith('/cancel-processing') || path.endsWith('/cancel-exit')) action = 'unprocess';
  if (path.endsWith('/reverse')) action = 'reverse';
  if (path.endsWith('/reset-password')) action = 'update';
  if (/\/(un)?assign-(driver|vehicle)$/.test(path)) action = 'assign';
  if (path.endsWith('/end-mission')) action = 'end_mission';
  if (/\/(end-maintenance|maintenance|attach-to-tractor)$/.test(path)) action = 'update';
  if (method === 'POST' && /^\/settings\/[^/]+$/.test(path)) action = 'update';
  if (/^\/billing-files\/[^/]+\/cancel$/.test(path)) action = 'cancel';
  if (/^\/billing-files\/[^/]+\/lines(\/[^/]+)?$/.test(path)) action = 'update';
  if (/^\/billing-files\/[^/]+\/(invoice-preview|invoices)$/.test(path)) action = 'issue';
  if (/^\/invoices\/[^/]+\/cancel$/.test(path)) action = 'cancel';
  if (/^\/billing-files\/[^/]+\/receipts$/.test(path)) action = 'receive';
  if (path.startsWith('/assistant/')) action = 'read';
  const profiles = MATRIX[prefix][action];
  if (!profiles) throw new Error(`Action « ${action} » absente de la matrice pour ${prefix}`);
  return profiles;
}

// ─── Comptes « en base » et tokens ────────────────────────────────────────────
const ACCOUNTS = {
  [A]: { id: 1, role: 'admin', can_import: false },
  [S]: { id: 2, role: 'supervisor', can_import: false },
  [SI]: { id: 3, role: 'supervisor', can_import: true },
  [O]: { id: 4, role: 'operator', can_import: false },
  [V]: { id: 5, role: 'viewer', can_import: false },
};
const BY_ID = Object.fromEntries(
  Object.values(ACCOUNTS).map((a) => [a.id, { ...a, email: `compte${a.id}@example.com`, is_active: true, must_change_password: false }])
);
// Le rôle inscrit dans chaque token est volontairement faux : seul le compte en base compte.
const TOKENS = Object.fromEntries(
  Object.entries(ACCOUNTS).map(([profile, { id }]) => [profile, `Bearer ${generateToken({ id, email: 'x@example.com', role: 'admin' })}`])
);

const ROUTES = guardedRoutes().map((route) => ({ ...route, url: `/api${route.path.replace(/:\w+/g, '1')}` }));
const CASES = ROUTES.flatMap((route) => {
  const allowed = expectedProfiles(route);
  return PROFILES.map((profile) => [route.key, profile, allowed.includes(profile), route]);
});

let server;
beforeAll(() => {
  server = app.listen(0);
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  clearUserCache();
  userModel.findById.mockImplementation(async (id) => BY_ID[id]);
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  console.error.mockRestore();
});

function send({ method, url }, token) {
  const call = request(server)[method.toLowerCase()](url);
  if (token) call.set('Authorization', token);
  return call.send({});
}

describe('matrice des permissions, route par route', () => {
  it('covers every route of every resource of the matrix', () => {
    expect(ROUTES.length).toBeGreaterThan(60);
    const prefixes = new Set(ROUTES.map(({ path }) => Object.keys(MATRIX).find((p) => path === p || path.startsWith(`${p}/`))));
    expect([...prefixes].sort()).toEqual(Object.keys(MATRIX).sort());
  });

  it.each(CASES)('%s — %s : autorisé = %s', async (key, profile, allowed, route) => {
    const res = await send(route, TOKENS[profile]);

    if (allowed) {
      expect({ key, profile, status: res.status }).not.toEqual(expect.objectContaining({ status: 403 }));
      expect(res.status).not.toBe(401);
    } else {
      expect({ key, profile, status: res.status, error: res.body.error }).toEqual({
        key,
        profile,
        status: 403,
        error: 'Accès refusé : permissions insuffisantes.',
      });
    }
  });

  it.each(ROUTES.map((route) => [route.key, route]))('%s — sans token : 401', async (key, route) => {
    const res = await send(route);

    expect(res.status).toBe(401);
  });
});

// Assistant : poser une question (POST) et effacer son propre historique (DELETE) ne touchent aucune donnée
// métier, comme les brouillons et « Mes téléchargements » ; l'assistant ne lit qu'en appelant des routes GET.
const isAssistant = (route) => route.path.startsWith('/assistant/');

describe('propriétés de la matrice', () => {
  it('le viewer n\'écrit sur aucune route', () => {
    const writable = CASES.filter(([, profile, allowed, route]) => profile === V && allowed && route.method !== 'GET' && !isAssistant(route));
    expect(writable.map(([key]) => key)).toEqual([]);
  });

  it('la caisse n\'a aucune route de modification ni de suppression (ajout seul)', () => {
    const cash = ROUTES.filter(({ key }) => /^(PUT|PATCH|DELETE) \/cash-transactions/.test(key));
    expect(cash).toEqual([]);
  });

  it('seul l\'admin supprime des données (hors caisse, où personne ne supprime)', () => {
    // Exception voulue : un fichier téléversé sur la page d'import n'est pas une donnée métier ;
    // son auteur (superviseur avec import délégué) peut le supprimer, les données importées restent.
    // Autre exception voulue : révoquer un lien de partage d'un bon de sortie ne supprime rien (le lien reste
    // dans la base, marqué révoqué) ; celui qui peut partager un bon peut aussi retirer l'accès qu'il a donné.
    const isRevocation = (route) => /^\/exit-documents\/[^/]+\/links\/[^/]+$/.test(route.path);
    // Dernière exception voulue : retirer une ligne d'un dossier encore ouvert (jamais facturée) est une
    // correction de saisie, journalisée ; le dossier lui-même ne se supprime jamais.
    const isOpenFileLine = (route) => /^\/billing-files\/[^/]+\/lines\/[^/]+$/.test(route.path);
    const deleters = new Set(
      CASES.filter(
        ([, , allowed, route]) =>
          allowed &&
          route.method === 'DELETE' &&
          !route.path.startsWith('/imports/') &&
          !isRevocation(route) &&
          !isOpenFileLine(route) &&
          !isAssistant(route)
      ).map(([, profile]) => profile)
    );
    expect([...deleters]).toEqual([A]);
  });

  it('la délégation de l\'import ne donne aucun autre droit que l\'import', () => {
    const extra = ROUTES.filter((route) => {
      const allowed = expectedProfiles(route);
      // La page d'import (envoi, historique, partage, suppression de ses fichiers) est l'objet même de la délégation.
      return allowed.includes(SI) !== allowed.includes(S) && !route.path.startsWith('/imports/');
    });
    expect(extra.map(({ key }) => key)).toEqual([]);
  });
});
