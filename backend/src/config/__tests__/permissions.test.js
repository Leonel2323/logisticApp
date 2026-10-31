const { hasPermission, permissionsFor, PERMISSIONS, ROLES } = require('../permissions');

// Matrice attendue, recopiée à la main depuis CLAUDE.md (« Rôles et Permissions »).
// Ne jamais la générer depuis permissions.js : le test vérifierait le code contre lui-même.
// containers:update ouvre la route ; sans containers:update_any, on ne modifie que ses propres
// conteneurs non traités (vérifié par containerService).
// Mouvements, plan comptable, embeddings : hors matrice ; lecture pour tous, écriture admin.
const A = 'admin';
const S = 'supervisor';
const O = 'operator';
const V = 'viewer';
const EVERYONE = [A, S, O, V];
const EXPECTED = {
  // Tableau de bord : la route est ouverte à tous ; chaque bloc suit la permission de sa source.
  'dashboard:read': EVERYONE,
  'users:read': [A, S],
  'users:create': [A],
  'users:update': [A],
  'audit:read': [A],
  'bookings:read': EVERYONE,
  'bookings:create': [A, S],
  'bookings:update': [A, S],
  'bookings:delete': [A],
  'containers:read': EVERYONE,
  'containers:create': [A, S, O],
  'containers:update': [A, S, O],
  'containers:update_any': [A, S],
  'containers:delete': [A],
  'containers:process': [A, S, O],
  'containers:unprocess': [A, S],
  'imports:create': [A],
  'clients:read': EVERYONE,
  'clients:create': [A, S],
  'clients:update': [A, S],
  'clients:delete': [A],
  'vehicles:read': EVERYONE,
  'vehicles:create': [A, S],
  'vehicles:update': [A, S],
  'vehicles:delete': [A],
  'vehicles:assign': [A, S],
  'vehicles:end_mission': [A, S, O],
  'drivers:read': EVERYONE,
  'drivers:create': [A, S],
  'drivers:update': [A, S],
  'drivers:delete': [A],
  'drivers:assign': [A, S],
  'sales:read': EVERYONE,
  'sales:create': [A, S],
  'sales:update': [A, S],
  'sales:delete': [A],
  'cash:read': [A, S, V],
  'cash:create': [A, S],
  'cash:reverse': [A, S],
  'expenses:read': [A, S, V],
  'expenses:create': [A, S],
  'expenses:update': [A, S],
  'expenses:delete': [A],
  'movements:read': EVERYONE,
  'accounts:read': EVERYONE,
  'accounts:create': [A],
  'accounts:update': [A],
  'accounts:delete': [A],
  'embeddings:read': EVERYONE,
  'embeddings:create': [A],
  'embeddings:update': [A],
  'embeddings:delete': [A],
  // Facturation : paramètres lus par les responsables, modifiés par l'admin seul (TVA, identité légale).
  'settings:read': [A, S],
  'settings:update': [A],
  // Tiers payés : l'opérateur choisit un tiers existant, il n'en crée pas (pas de doublons).
  'third_parties:read': EVERYONE,
  'third_parties:create': [A, S],
  'third_parties:update': [A, S],
  'third_parties:delete': [A],
  // Catalogue : nature et compte d'un libellé engagent la comptabilité, l'admin seul les gère.
  'billing_items:read': EVERYONE,
  'billing_items:create': [A],
  'billing_items:update': [A],
  'billing_items:delete': [A],
  // Dossiers DEB : l'operator ouvre et complète ; l'annulation motivée revient aux responsables.
  'billing:read': EVERYONE,
  'billing:create': [A, S, O],
  'billing:update': [A, S, O],
  'billing:cancel': [A, S],
  'invoices:read': EVERYONE,
  'invoices:issue': [A, S],
  'invoices:cancel': [A],
  'receipts:create': [A, S],
  'receipts:reverse': [A],
  // Assistant de consultation (lecture seule) : ouvert à tous ; chaque fonction exige la permission de sa route.
  'assistant:read': EVERYONE,
};

const user = (role, extra = {}) => ({ id: 1, role, is_active: true, can_import: false, ...extra });

describe('matrice des permissions', () => {
  it('knows the four roles', () => {
    expect([...ROLES].sort()).toEqual([A, O, S, V].sort());
  });

  it('declares exactly the expected permissions (no forgotten or extra one)', () => {
    expect(Object.keys(PERMISSIONS).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it.each(Object.entries(EXPECTED))('%s is granted to [%s] only', (permission, roles) => {
    for (const role of EVERYONE) {
      expect({ role, granted: hasPermission(user(role), permission) }).toEqual({ role, granted: roles.includes(role) });
    }
  });

  it('the viewer never writes anything', () => {
    const writes = permissionsFor(user(V)).filter((p) => !p.endsWith(':read'));
    expect(writes).toEqual([]);
  });

  it('a cash entry can never be modified or deleted: the permissions do not even exist', () => {
    expect(PERMISSIONS).not.toHaveProperty('cash:update');
    expect(PERMISSIONS).not.toHaveProperty('cash:delete');
  });
});

describe('délégation de l\'import Excel (can_import)', () => {
  it('lets a supervisor import only when the admin delegated it', () => {
    expect(hasPermission(user(S), 'imports:create')).toBe(false);
    expect(hasPermission(user(S, { can_import: true }), 'imports:create')).toBe(true);
    expect(permissionsFor(user(S, { can_import: true }))).toContain('imports:create');
  });

  it('ignores the flag for any other role (only a supervisor can receive it)', () => {
    expect(hasPermission(user(O, { can_import: true }), 'imports:create')).toBe(false);
    expect(hasPermission(user(V, { can_import: true }), 'imports:create')).toBe(false);
  });

  it('delegates nothing else than the import', () => {
    const delegated = permissionsFor(user(S, { can_import: true }));
    expect(delegated.filter((p) => !permissionsFor(user(S)).includes(p))).toEqual(['imports:create']);
  });
});

describe('refus par défaut', () => {
  it('denies an inactive account, a missing user, an unknown role or an unknown permission', () => {
    expect(hasPermission(user(A, { is_active: false }), 'bookings:read')).toBe(false);
    expect(hasPermission(undefined, 'bookings:read')).toBe(false);
    expect(hasPermission(user('inconnu'), 'bookings:read')).toBe(false);
    expect(hasPermission(user(A), 'bookings:archive')).toBe(false);
  });

  it('lists no permission for an inactive or unknown user', () => {
    expect(permissionsFor(user(A, { is_active: false }))).toEqual([]);
    expect(permissionsFor(undefined)).toEqual([]);
  });

  it('lists the permissions of a user, sorted', () => {
    expect(permissionsFor(user(O))).toEqual(Object.keys(EXPECTED).filter((p) => EXPECTED[p].includes(O)).sort());
  });
});
