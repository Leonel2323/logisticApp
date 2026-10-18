// Fichiers de la page d'import : chaque fichier analysé est conservé (historique), l'import se
// fait ensuite depuis la copie conservée (pas de second envoi). Le fichier peut être téléchargé,
// partagé avec d'autres comptes ayant accès à l'import, ou supprimé : rien de tout cela ne
// touche aux données déjà importées (aucune donnée métier ne référence ces fichiers).
const crypto = require('crypto');
const importFileModel = require('../models/importFileModel');
const bookingModel = require('../models/bookingModel');
const audit = require('./auditService');
const importLock = require('./importLock');
const { readWorkbook, importRows, ImportFileError } = require('./excelImportService');
const { extractBookingDocument, DocumentError } = require('./bookingDocumentService');
const { create: bookingCreateSchema } = require('../validations/bookingValidation');
const { joiPrefs, formatJoiError } = require('../validations/joiMessages');
const { IMPORT_FILE_MIME_TYPES } = require('../constants/importFiles');

// Au-delà, le script CLI (sans délai de requête) est la voie prévue : ~1,8 s par ligne nouvelle.
const MAX_IMPORT_ROWS = 100;
const PDF_SIGNATURE = Buffer.from('%PDF-');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

const doualaDateTime = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Africa/Douala',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
/** « 14/10/2026 à 10:00 » à l'heure de Douala. */
function frDateTime(value) {
  const parts = Object.fromEntries(doualaDateTime.formatToParts(new Date(value)).map(({ type, value: part }) => [type, part]));
  return `${parts.day}/${parts.month}/${parts.year} à ${parts.hour}:${parts.minute}`;
}

/** Qui regarde : son id, admin ou non (l'admin voit tous les fichiers). */
const viewerOf = (user, scope) => ({ userId: user.id, isAdmin: user.role === 'admin', scope });
/** Auteur du fichier ou administrateur : peut le partager et le supprimer. */
const canManage = (file, user) => file.uploaded_by === user.id || user.role === 'admin';

/** Fichier tel qu'exposé : jamais le contenu ; droits du compte sur ce fichier. */
function toFile(row, user, shares = []) {
  const { content: _content, preview, ...meta } = row;
  return {
    ...meta,
    ...(preview === undefined ? {} : { preview }),
    shares,
    can_manage: canManage(row, user),
    shared_with_me: row.uploaded_by !== user.id && shares.some((share) => share.user_id === user.id),
  };
}

// ---------------------------------------------------------------------------
// Analyse (aperçu, aucune écriture métier)
// ---------------------------------------------------------------------------

/** Aperçu d'un fichier de suivi Excel : lignes lues et ce que l'import créerait. */
async function analyseExcel(buffer, fileName, userId) {
  const { rows, ...sheet } = await readWorkbook(buffer);
  if (rows.length === 0) throw new ImportFileError("Aucune ligne de données sous l'en-tête.");
  if (rows.length > MAX_IMPORT_ROWS) {
    throw new ImportFileError(
      `Trop de lignes (${rows.length}) : ${MAX_IMPORT_ROWS} maximum par import depuis l'application. ` +
        'Découpez le fichier ou utilisez le script npm run import:excel.'
    );
  }
  const report = await importRows(rows, { dryRun: true, userId });
  return { file: { name: fileName, ...sheet }, report };
}

/** Aperçu d'un PDF de confirmation de booking : champs lus, client rapproché, manquants. */
async function analysePdf(buffer, fileName) {
  const document = await extractBookingDocument({ buffer, originalname: fileName });
  if (Object.keys(document.fields).length === 0) {
    throw new DocumentError('Aucune information de booking reconnue dans ce PDF : est-ce bien une confirmation de booking générée par la compagnie ?');
  }
  return { document };
}

/**
 * Enregistre et analyse un fichier reçu (req.file de multer). Un fichier illisible est gardé,
 * marqué « échec », avec la raison : l'historique dit ce qui a été tenté.
 */
async function upload(user, file) {
  const kind = file.buffer.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE) ? 'pdf' : 'excel';
  let preview = null;
  let error = null;
  try {
    preview = kind === 'pdf' ? await analysePdf(file.buffer, file.originalname) : await analyseExcel(file.buffer, file.originalname, user.id);
  } catch (err) {
    // Seuls les refus de lecture sont un « échec » du fichier ; une panne remonte (500).
    if (!(err instanceof ImportFileError || err instanceof DocumentError)) throw err;
    error = err.message;
  }

  const saved = await importFileModel.create({
    file_name: file.originalname.slice(0, 255),
    kind,
    mime_type: IMPORT_FILE_MIME_TYPES[kind],
    size_bytes: file.buffer.length,
    sha256: crypto.createHash('sha256').update(file.buffer).digest('hex'),
    content: file.buffer,
    status: error ? 'failed' : 'analysed',
    preview,
    error,
    uploaded_by: user.id,
  });
  await audit.logSafely({
    userId: user.id,
    action: 'import_file.upload',
    resource: 'import_files',
    resourceId: saved.id,
    details: { file_name: saved.file_name, kind, size_bytes: saved.size_bytes, status: saved.status },
  });
  return toFile(saved, user);
}

// ---------------------------------------------------------------------------
// Import depuis la copie conservée
// ---------------------------------------------------------------------------

async function commitExcel(req, file) {
  if (!importLock.acquire()) throw httpError(409, 'Un import est déjà en cours. Réessayez dans quelques instants.');
  try {
    const { rows, ...sheet } = await readWorkbook(file.content);
    const report = await importRows(rows, { dryRun: false, userId: req.user.id });
    const result = { file: { name: file.file_name, ...sheet }, report };
    const updated = await importFileModel.markImported(file.id, { userId: req.user.id, result });
    await audit.logSafely({
      userId: req.user.id,
      action: 'import.commit',
      resource: 'imports',
      resourceId: file.id,
      details: { file: file.file_name, file_id: file.id, total: report.total, created: report.created, errors: report.errors.length },
      ip: req.ip,
    });
    return updated;
  } finally {
    importLock.release();
  }
}

async function commitPdf(req, file) {
  // Relu au moment d'importer : un client créé ou un booking enregistré entre-temps compte.
  const document = await extractBookingDocument({ buffer: file.content, originalname: file.file_name });
  if (document.existing_booking) {
    throw httpError(409, `Le booking « ${document.existing_booking.booking_number} » est déjà enregistré : rien à créer.`);
  }
  if (document.missing.length > 0) {
    throw httpError(
      422,
      `Informations manquantes dans le PDF : ${document.missing.map((item) => item.label).join(', ')}. Complétez-les dans le formulaire du booking.`
    );
  }
  const { error, value } = bookingCreateSchema.validate(document.fields, { ...joiPrefs, abortEarly: false, stripUnknown: true });
  if (error) throw httpError(400, formatJoiError(error));

  let updated = null;
  await audit.record(
    req,
    {
      action: 'booking.create',
      resource: 'bookings',
      details: (booking) => ({ booking_number: booking.booking_number, client_id: booking.client_id, import_file_id: file.id }),
    },
    async (trx) => {
      const booking = await bookingModel.create({ ...value, created_by: req.user.id }, trx);
      updated = await importFileModel.markImported(
        file.id,
        { userId: req.user.id, result: { booking: { id: booking.id, booking_number: booking.booking_number } } },
        trx
      );
      if (!updated) throw httpError(409, 'Ce fichier vient d’être importé par un autre compte : actualisez la page.');
      return booking;
    }
  );
  return updated;
}

/** Importe un fichier analysé, depuis sa copie conservée. */
async function commit(req, id) {
  const file = await importFileModel.findVisible(id, viewerOf(req.user), { withContent: true });
  if (!file) return null;
  if (file.status === 'failed') throw httpError(409, 'Ce fichier n’a pas pu être lu : il ne peut pas être importé.');
  if (file.status === 'imported') throw httpError(409, `Ce fichier a déjà été importé le ${frDateTime(file.imported_at)}.`);
  const updated = file.kind === 'pdf' ? await commitPdf(req, file) : await commitExcel(req, file);
  return toFile(updated, req.user, await sharesFor(updated.id));
}

// ---------------------------------------------------------------------------
// Historique, téléchargement, partage, suppression
// ---------------------------------------------------------------------------

async function sharesFor(id) {
  return (await importFileModel.sharesOf([id])).get(id) ?? [];
}

async function list(user, { scope, status, search, page, limit }) {
  const { data, pagination } = await importFileModel.list(viewerOf(user, scope), { status, search, page, limit });
  return { files: data.map((row) => toFile(row, user, row.shares)), pagination };
}

function stats(user) {
  return importFileModel.stats(viewerOf(user));
}

/** Fichier avec son aperçu (pour reprendre un import), ou null. */
async function get(user, id) {
  const file = await importFileModel.findVisible(id, viewerOf(user));
  return file ? toFile(file, user, await sharesFor(id)) : null;
}

/** Contenu à télécharger : nom, type, octets ; null si absent ou non visible. */
async function download(req, id) {
  const file = await importFileModel.findVisible(id, viewerOf(req.user), { withContent: true });
  if (!file) return null;
  await audit.logSafely({
    userId: req.user.id,
    action: 'import_file.download',
    resource: 'import_files',
    resourceId: id,
    details: { file_name: file.file_name },
    ip: req.ip,
  });
  return { file_name: file.file_name, mime_type: file.mime_type, content: file.content };
}

/** Comptes avec qui partager (accès à l'import, actifs), sauf soi. */
function recipients(user, { search } = {}) {
  return importFileModel.recipients(user.id, { search });
}

/**
 * Partage avec des comptes ayant accès à l'import. Auteur ou admin seulement ; un compte sans
 * accès, inactif ou inconnu est refusé (rien n'est partagé).
 */
async function share(req, id, userIds) {
  const file = await importFileModel.findVisible(id, viewerOf(req.user));
  if (!file) return null;
  if (!canManage(file, req.user)) throw httpError(403, 'Seul l’auteur du fichier ou un administrateur peut le partager.');

  const wanted = [...new Set(userIds)].filter((userId) => userId !== file.uploaded_by);
  const allowed = new Map((await importFileModel.recipients(file.uploaded_by)).map((account) => [account.id, account]));
  const refused = wanted.filter((userId) => !allowed.has(userId));
  if (refused.length > 0) {
    throw httpError(400, 'Partage impossible : un des comptes choisis n’a pas accès à l’import ou est désactivé.');
  }

  const added = await importFileModel.addShares(id, wanted, req.user.id);
  if (added.length > 0) {
    await audit.logSafely({
      userId: req.user.id,
      action: 'import_file.share',
      resource: 'import_files',
      resourceId: id,
      details: { file_name: file.file_name, user_ids: added },
      ip: req.ip,
    });
  }
  return toFile(file, req.user, await sharesFor(id));
}

/**
 * Retire un partage : l'auteur ou l'admin retire n'importe quel destinataire ; un destinataire
 * peut retirer le fichier de sa propre liste.
 */
async function unshare(req, id, userId) {
  const file = await importFileModel.findVisible(id, viewerOf(req.user));
  if (!file) return null;
  if (!canManage(file, req.user) && userId !== req.user.id) {
    throw httpError(403, 'Vous ne pouvez retirer que votre propre accès à ce fichier.');
  }
  const removed = await importFileModel.removeShare(id, userId);
  if (!removed) throw httpError(404, 'Ce fichier n’est pas partagé avec ce compte.');
  await audit.logSafely({
    userId: req.user.id,
    action: 'import_file.unshare',
    resource: 'import_files',
    resourceId: id,
    details: { file_name: file.file_name, user_id: userId },
    ip: req.ip,
  });
  return { removed: true };
}

/** Supprime le fichier pour tout le monde (auteur ou admin) ; les données importées restent. */
async function remove(req, id) {
  const file = await importFileModel.findVisible(id, viewerOf(req.user));
  if (!file) return null;
  if (!canManage(file, req.user)) throw httpError(403, 'Seul l’auteur du fichier ou un administrateur peut le supprimer.');
  return audit.record(
    req,
    {
      action: 'import_file.delete',
      resource: 'import_files',
      resourceId: id,
      details: (deleted) => ({
        file_name: deleted.file_name,
        kind: deleted.kind,
        status: deleted.status,
        uploaded_by: deleted.uploaded_by,
        size_bytes: deleted.size_bytes,
      }),
    },
    (trx) => importFileModel.remove(id, trx)
  );
}

module.exports = { upload, commit, list, stats, get, download, recipients, share, unshare, remove, MAX_IMPORT_ROWS };
