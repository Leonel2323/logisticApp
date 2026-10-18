const multer = require('multer');
const { failure } = require('../utils/apiResponse');

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const XLSX_MIME_TYPES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  // Certains navigateurs envoient un type générique pour les .xlsx.
  'application/octet-stream',
];
// Un .xlsx est une archive zip : on vérifie la signature, pas seulement le nom.
const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const PDF_SIGNATURE = Buffer.from('%PDF-');

class UploadError extends Error {}

/**
 * Reçoit un unique fichier dans le champ multipart "file" (req.file.buffer), gardé en mémoire
 * uniquement : jamais écrit sur le disque du serveur. Nom, type et signature sont vérifiés.
 *
 * @param {{ accepts: { extension: RegExp, mimeTypes: string[], signature: Buffer }[],
 *   messages: { type: string, missing: string, invalid: string, count: string } }} options
 */
function createUpload({ accepts, messages }) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_SIZE, files: 1 },
    fileFilter(req, file, callback) {
      const accepted = accepts.some(({ extension, mimeTypes }) => extension.test(file.originalname) && mimeTypes.includes(file.mimetype));
      return accepted ? callback(null, true) : callback(new UploadError(messages.type));
    },
  }).single('file');

  function uploadErrorMessage(err) {
    if (err instanceof UploadError) return err.message;
    if (err.code === 'LIMIT_FILE_SIZE') return `Fichier trop volumineux (${MAX_FILE_SIZE / 1024 / 1024} Mo maximum).`;
    if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') return messages.count;
    return 'Envoi du fichier invalide.';
  }

  return function receive(req, res, next) {
    upload(req, res, (err) => {
      if (err instanceof UploadError || err instanceof multer.MulterError) {
        return failure(res, uploadErrorMessage(err), 400);
      }
      if (err) return next(err);

      if (!req.file) return failure(res, messages.missing, 400);
      const { buffer, originalname } = req.file;
      // Le contenu doit correspondre à l'extension annoncée (un .pdf renommé en .xlsx est refusé).
      const kind = accepts.find(({ extension }) => extension.test(originalname));
      if (!kind || !buffer.subarray(0, kind.signature.length).equals(kind.signature)) {
        return failure(res, messages.invalid, 400);
      }
      return next();
    });
  };
}

const XLSX = { extension: /\.xlsx$/i, mimeTypes: XLSX_MIME_TYPES, signature: ZIP_SIGNATURE };
const PDF = { extension: /\.pdf$/i, mimeTypes: ['application/pdf', 'application/octet-stream'], signature: PDF_SIGNATURE };

/** Import Excel en masse : un unique fichier .xlsx. */
const uploadExcel = createUpload({
  accepts: [XLSX],
  messages: {
    type: 'Seuls les fichiers Excel .xlsx sont acceptés.',
    missing: 'Aucun fichier reçu : joignez un fichier .xlsx dans le champ « file ».',
    invalid: "Le fichier n'est pas un classeur .xlsx valide.",
    count: 'Envoyez un seul fichier .xlsx dans le champ « file ».',
  },
});

/** Document d'un booking à lire pour pré-remplir la création : un classeur .xlsx ou un PDF. */
const uploadBookingDocument = createUpload({
  accepts: [XLSX, PDF],
  messages: {
    type: 'Seuls les classeurs Excel (.xlsx) et les PDF sont acceptés.',
    missing: 'Aucun document reçu : joignez un fichier .xlsx ou .pdf dans le champ « file ».',
    invalid: 'Le contenu du fichier ne correspond pas à un classeur .xlsx ou à un PDF valide.',
    count: 'Envoyez un seul document (.xlsx ou .pdf) dans le champ « file ».',
  },
});

/** Page d'import : fichier de suivi Excel (.xlsx) ou PDF de confirmation de booking. */
const uploadImportFile = createUpload({
  accepts: [XLSX, PDF],
  messages: {
    type: 'Seuls les fichiers Excel (.xlsx) et PDF sont acceptés.',
    missing: 'Aucun fichier reçu : joignez un fichier .xlsx ou .pdf dans le champ « file ».',
    invalid: 'Le contenu du fichier ne correspond pas à un classeur .xlsx ou à un PDF valide.',
    count: 'Envoyez un seul fichier (.xlsx ou .pdf) dans le champ « file ».',
  },
});

module.exports = { uploadExcel, uploadBookingDocument, uploadImportFile, MAX_FILE_SIZE };
