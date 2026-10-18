// Fichiers téléversés sur la page d'import. Doit rester aligné sur la migration
// 20261024000001_create_import_files (contraintes import_files_*) : un test le vérifie.
const IMPORT_FILE_KINDS = Object.freeze(['excel', 'pdf']);
const IMPORT_FILE_STATUSES = Object.freeze(['analysed', 'imported', 'failed']);
const IMPORT_FILE_MAX_BYTES = 5 * 1024 * 1024;

// Types renvoyés au téléchargement.
const IMPORT_FILE_MIME_TYPES = Object.freeze({
  excel: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
});

// Partage : au plus 20 comptes ajoutés par demande.
const IMPORT_SHARE_MAX = 20;

module.exports = { IMPORT_FILE_KINDS, IMPORT_FILE_STATUSES, IMPORT_FILE_MAX_BYTES, IMPORT_FILE_MIME_TYPES, IMPORT_SHARE_MAX };
