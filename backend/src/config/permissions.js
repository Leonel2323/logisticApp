// Source unique des permissions : chaque route déclare celle qu'elle exige
// (requirePermission), jamais une liste de rôles. Voir CLAUDE.md, « Rôles et Permissions ».
//
// Conteneurs : containers:update ouvre la route ; sans containers:update_any, on ne modifie
// que ses propres conteneurs non traités (containerService). L'operator marque traité ;
// seuls admin et supervisor annulent un traitement.
// Mouvements : historique en lecture seule pour tous ; il s'écrit par containers:process
// (traitement) et containers:unprocess (annulation), jamais à la main (trigger en base).
// Plan comptable, embeddings : hors matrice ; lecture pour tous, écriture admin.
// Caisse : ajout seul ; ni modification ni suppression (aucune route, triggers en base),
// correction par contre-écriture (cash:reverse).

const ROLES = Object.freeze(['admin', 'supervisor', 'operator', 'viewer']);

const EVERYONE = ['admin', 'supervisor', 'operator', 'viewer'];
const STAFF = ['admin', 'supervisor', 'operator'];
const MANAGERS = ['admin', 'supervisor'];
const ADMIN = ['admin'];

// Ressource métier : lecture pour tous, CRU admin/supervisor, D admin.
function managed(resource) {
  return {
    [`${resource}:read`]: EVERYONE,
    [`${resource}:create`]: MANAGERS,
    [`${resource}:update`]: MANAGERS,
    [`${resource}:delete`]: ADMIN,
  };
}

// Données techniques : lecture pour tous, écriture réservée à l'admin.
function adminWrite(resource) {
  return {
    [`${resource}:read`]: EVERYONE,
    [`${resource}:create`]: ADMIN,
    [`${resource}:update`]: ADMIN,
    [`${resource}:delete`]: ADMIN,
  };
}

const PERMISSIONS = Object.freeze({
  // Tableau de bord : ouvert à tous les rôles ; chaque bloc exige ensuite la permission de sa source
  // (dashboardService), si bien qu'un rôle ne voit jamais ce qu'il ne pourrait pas lire ailleurs.
  'dashboard:read': EVERYONE,

  'users:read': MANAGERS,
  'users:create': ADMIN,
  'users:update': ADMIN,
  'audit:read': ADMIN,

  ...managed('bookings'),

  'containers:read': EVERYONE,
  'containers:create': STAFF,
  'containers:update': STAFF,
  'containers:update_any': MANAGERS,
  'containers:delete': ADMIN,
  'containers:process': STAFF,
  'containers:unprocess': MANAGERS,

  'imports:create': ADMIN,

  ...managed('clients'),
  ...managed('vehicles'),
  // Affectation / retrait du chauffeur d'un véhicule, tracés au journal d'audit.
  'vehicles:assign': MANAGERS,
  // Fin d'une mission : la mission naît du traitement d'un conteneur (containers:process), celui
  // qui traite sur le terrain la clôt aussi. Maintenance et rattachement : vehicles:update.
  'vehicles:end_mission': STAFF,
  ...managed('drivers'),
  // Affectation / retrait du véhicule d'un chauffeur, tracés au journal d'audit.
  'drivers:assign': MANAGERS,
  ...managed('sales'),

  'cash:read': ['admin', 'supervisor', 'viewer'],
  'cash:create': MANAGERS,
  'cash:reverse': MANAGERS,

  'expenses:read': ['admin', 'supervisor', 'viewer'],
  'expenses:create': MANAGERS,
  'expenses:update': MANAGERS,
  'expenses:delete': ADMIN,

  'movements:read': EVERYONE,
  ...adminWrite('accounts'),
  ...adminWrite('embeddings'),

  // Facturation. Paramètres (TVA, identité légale, démarrage) : lus par les responsables, versionnés par l'admin.
  'settings:read': MANAGERS,
  'settings:update': ADMIN,
  // Tiers payés : l'opérateur choisit un tiers existant, il n'en crée pas (homogénéité, pas de doublons).
  ...managed('third_parties'),
  // Catalogue : la nature et le compte d'un libellé engagent la comptabilité, l'admin seul les gère.
  ...adminWrite('billing_items'),
  // Dossiers DEB : l'opérateur ouvre le dossier et saisit les débours qu'il a payés ; l'annulation (motivée,
  // définitive, numéro conservé) revient aux responsables. Un dossier ne se supprime jamais.
  'billing:read': EVERYONE,
  'billing:create': STAFF,
  'billing:update': STAFF,
  'billing:cancel': MANAGERS,
  // Factures : lues par tous ; émises par les responsables (numéro FAC sans trou, ou spécimen SPC avant le
  // démarrage) ; annulées par l'admin seul, avec un motif (le numéro reste attribué et visible).
  'invoices:read': EVERYONE,
  'invoices:issue': MANAGERS,
  'invoices:cancel': ADMIN,
  // Encaissements : saisis par les responsables (provision, règlement, remboursement) ; une erreur s'annule avec un
  // motif, par l'admin seul (l'encaissement reste visible). Lecture avec le dossier (billing:read).
  'receipts:create': MANAGERS,
  'receipts:reverse': ADMIN,

  // Assistant de consultation : lecture seule, ouvert à tous. Chacune de ses fonctions appelle une route GET
  // avec le jeton de la personne : elle n'obtient jamais plus que ce que ses écrans montrent.
  'assistant:read': EVERYONE,
});

// Permissions déléguées par l'admin à un utilisateur précis, en plus de son rôle.
// can_import n'est valable que pour un supervisor (aussi garanti par une contrainte en base).
const DELEGATIONS = Object.freeze({
  'imports:create': (user) => user.role === 'supervisor' && user.can_import === true,
});

/**
 * Refus par défaut : utilisateur absent ou inactif, rôle inconnu ou permission inconnue → false.
 * @param {{ role?: string, is_active?: boolean, can_import?: boolean } | undefined} user
 * @param {string} permission
 */
function hasPermission(user, permission) {
  if (!user || user.is_active !== true) return false;
  const roles = PERMISSIONS[permission];
  if (!roles) return false;
  if (roles.includes(user.role)) return true;
  const delegation = DELEGATIONS[permission];
  return Boolean(delegation && delegation(user));
}

/** Permissions effectives d'un utilisateur (rôle + délégations), triées. */
function permissionsFor(user) {
  return Object.keys(PERMISSIONS)
    .filter((permission) => hasPermission(user, permission))
    .sort();
}

module.exports = { ROLES, PERMISSIONS, hasPermission, permissionsFor };
