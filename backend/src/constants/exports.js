// Source unique des exports « Mes téléchargements » (service, validation Joi, tests). Les valeurs
// des contraintes en base sont figées dans la migration 20261030000001 ; un test vérifie l'accord.

// Modules exportables et permission de lecture exigée (la même que l'écran du module).
const EXPORT_MODULES = Object.freeze(['bookings', 'containers', 'clients', 'vehicles', 'drivers', 'billing_files', 'invoices']);
const EXPORT_PERMISSIONS = Object.freeze({
  bookings: 'bookings:read',
  containers: 'containers:read',
  clients: 'clients:read',
  vehicles: 'vehicles:read',
  drivers: 'drivers:read',
  billing_files: 'billing:read',
  invoices: 'invoices:read',
});

// PDF (document mis en page) ou Excel (exploitation des données).
const EXPORT_FORMATS = Object.freeze(['pdf', 'xlsx']);
const EXPORT_MIME_TYPES = Object.freeze({
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
});

// Conservation : un fichier généré est gardé 90 jours (délai remis à zéro à chaque mise à jour).
const EXPORT_RETENTION_DAYS = 90;
// Bornes : un export compte au plus 5 000 lignes (au-delà, l'utilisateur affine ses filtres) ;
// un compte garde au plus 50 téléchargements ; un fichier pèse au plus 20 Mo.
const MAX_EXPORT_ROWS = 5000;
const MAX_EXPORTS_PER_USER = 50;
const MAX_EXPORT_BYTES = 20 * 1024 * 1024;
const EXPORT_NAME_MAX = 120;
// « Expire bientôt » : un fichier dont la conservation s'achève dans ce délai (jours).
const EXPORT_EXPIRY_WARNING_DAYS = 7;
// Tris de la liste (le premier est celui par défaut).
const EXPORT_SORTS = Object.freeze(['recent', 'oldest', 'name', 'size', 'expiry']);

module.exports = {
  EXPORT_MODULES,
  EXPORT_PERMISSIONS,
  EXPORT_FORMATS,
  EXPORT_MIME_TYPES,
  EXPORT_RETENTION_DAYS,
  MAX_EXPORT_ROWS,
  MAX_EXPORTS_PER_USER,
  MAX_EXPORT_BYTES,
  EXPORT_NAME_MAX,
  EXPORT_EXPIRY_WARNING_DAYS,
  EXPORT_SORTS,
};
