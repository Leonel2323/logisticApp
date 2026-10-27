const exportService = require('../services/exportService');
const { success, failure } = require('../utils/apiResponse');

// « Mes téléchargements » : chaque compte ne voit et ne gère que ses exports. Les droits du module
// exporté sont vérifiés par le service (création, téléchargement, mise à jour).

const NOT_FOUND = 'Téléchargement introuvable ou expiré.';

/** POST /api/exports : génère l'export d'un module avec les filtres de son écran. */
async function create(req, res, next) {
  try {
    return success(res, await exportService.create(req, req.body), 201);
  } catch (err) {
    return next(err);
  }
}

/** GET /api/exports : exports conservés du compte, les plus récents d'abord. */
async function list(req, res, next) {
  try {
    return success(res, await exportService.list(req.user, req.query));
  } catch (err) {
    return next(err);
  }
}

/** Nom de fichier d'un en-tête Content-Disposition : repli ASCII et nom exact (RFC 5987). */
function contentDisposition(fileName) {
  const ascii = fileName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]|["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/** GET /api/exports/:id/file : le fichier généré, tel qu'enregistré. */
async function download(req, res, next) {
  try {
    const file = await exportService.download(req, Number(req.params.id));
    if (!file) return failure(res, NOT_FOUND, 404);
    res.set({
      'Content-Type': file.mimeType,
      'Content-Length': String(file.content.length),
      'Content-Disposition': contentDisposition(file.fileName),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.status(200).send(file.content);
  } catch (err) {
    return next(err);
  }
}

/** POST /api/exports/:id/refresh : régénère avec les mêmes filtres et les données du moment. */
async function refresh(req, res, next) {
  try {
    const updated = await exportService.refresh(req, Number(req.params.id));
    if (!updated) return failure(res, NOT_FOUND, 404);
    return success(res, updated);
  } catch (err) {
    return next(err);
  }
}

/** PATCH /api/exports/:id : renomme. */
async function rename(req, res, next) {
  try {
    const updated = await exportService.rename(req.user, Number(req.params.id), req.body.name);
    if (!updated) return failure(res, NOT_FOUND, 404);
    return success(res, updated);
  } catch (err) {
    return next(err);
  }
}

/** DELETE /api/exports/:id : supprime l'export du compte. */
async function remove(req, res, next) {
  try {
    const removed = await exportService.remove(req, Number(req.params.id));
    if (!removed) return failure(res, NOT_FOUND, 404);
    return success(res, { id: removed.id });
  } catch (err) {
    return next(err);
  }
}

module.exports = { create, list, download, refresh, rename, remove };
