// « Mes téléchargements » : règles d'affichage des exports. Le serveur génère, conserve et juge
// les droits ; l'écran ne fait que présenter.

/** Modules exportables, dans l'ordre du menu : leur liste et la permission qui l'ouvre. */
export const EXPORT_MODULES = Object.freeze([
  { module: 'bookings', path: '/bookings', permission: 'bookings:read' },
  { module: 'containers', path: '/containers', permission: 'containers:read' },
  { module: 'clients', path: '/clients', permission: 'clients:read' },
  { module: 'vehicles', path: '/vehicles', permission: 'vehicles:read' },
  { module: 'drivers', path: '/drivers', permission: 'drivers:read' },
  { module: 'billing_files', path: '/facturation/dossiers', permission: 'billing:read' },
  { module: 'invoices', path: '/facturation/factures', permission: 'invoices:read' },
]);

// Formats de la liste (mêmes valeurs que le serveur).
export const EXPORT_FORMAT_VALUES = Object.freeze(['pdf', 'xlsx']);

// Un fichier qui expire dans 7 jours ou moins est signalé.
export const EXPIRY_WARNING_DAYS = 7;

/** Nom de fichier : le nom de l'export sans caractère interdit, avec son extension (comme le serveur). */
export function exportFileName({ name, format, module }) {
  // eslint-disable-next-line no-control-regex
  const base = String(name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim() || module;
  return `${base}.${format}`;
}

/** Jours entiers restant avant l'expiration (0 le dernier jour), jamais négatifs. */
export function daysLeft(expiresAt, now = new Date()) {
  const ms = new Date(expiresAt).getTime() - now.getTime();
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.floor(ms / 86_400_000));
}

/** Taille lisible : « 83 Ko », « 1,2 Mo » (unités françaises et anglaises fournies par l'appelant). */
export function formatSize(bytes, { kilo = 'Ko', mega = 'Mo', locale = 'fr-FR' } = {}) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} ${kilo}`;
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / (1024 * 1024))} ${mega}`;
}

/**
 * Filtres d'une liste prêts à exporter : sans pagination ni valeur vide (le serveur valide).
 * @param {Object} filters - filtres lus dans l'URL de la liste
 */
export function exportFilters(filters = {}) {
  return Object.fromEntries(
    Object.entries(filters).filter(([key, value]) => key !== 'page' && key !== 'limit' && value !== undefined && value !== null && value !== '')
  );
}
