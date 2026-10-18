const importFileService = require('../services/importFileService');
const { success, failure } = require('../utils/apiResponse');

const NOT_FOUND = 'Fichier introuvable.';

/** Recherche vide d'une URL (« ?search= ») : aucun filtre. */
function cleanQuery(query) {
  const { search, ...rest } = query;
  return search ? { ...rest, search } : rest;
}

/** GET /api/imports/files : historique visible par le compte (les plus récents d'abord). */
async function list(req, res, next) {
  try {
    return success(res, await importFileService.list(req.user, cleanQuery(req.query)));
  } catch (err) {
    return next(err);
  }
}

/** GET /api/imports/files/stats : compteurs des cartes de l'historique. */
async function stats(req, res, next) {
  try {
    return success(res, await importFileService.stats(req.user));
  } catch (err) {
    return next(err);
  }
}

/** POST /api/imports/files (multipart « file ») : enregistre et analyse, sans rien importer. */
async function upload(req, res, next) {
  try {
    return success(res, await importFileService.upload(req.user, req.file), 201);
  } catch (err) {
    return next(err);
  }
}

/** GET /api/imports/files/:id : fichier avec son aperçu (reprendre un import). */
async function detail(req, res, next) {
  try {
    const file = await importFileService.get(req.user, Number(req.params.id));
    if (!file) return failure(res, NOT_FOUND, 404);
    return success(res, file);
  } catch (err) {
    return next(err);
  }
}

/** POST /api/imports/files/:id/import : import réel, depuis la copie conservée. */
async function commit(req, res, next) {
  try {
    const file = await importFileService.commit(req, Number(req.params.id));
    if (!file) return failure(res, NOT_FOUND, 404);
    return success(res, file);
  } catch (err) {
    return next(err);
  }
}

/** Nom de fichier d'un en-tête Content-Disposition : repli ASCII et nom exact (RFC 5987). */
function contentDisposition(fileName) {
  const ascii = fileName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]|["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/** GET /api/imports/files/:id/download : le fichier tel qu'il a été téléversé. */
async function download(req, res, next) {
  try {
    const file = await importFileService.download(req, Number(req.params.id));
    if (!file) return failure(res, NOT_FOUND, 404);
    res.set({
      'Content-Type': file.mime_type,
      'Content-Length': String(file.content.length),
      'Content-Disposition': contentDisposition(file.file_name),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.status(200).send(file.content);
  } catch (err) {
    return next(err);
  }
}

/** GET /api/imports/recipients : comptes avec qui partager (accès à l'import). */
async function recipients(req, res, next) {
  try {
    return success(res, await importFileService.recipients(req.user, cleanQuery(req.query)));
  } catch (err) {
    return next(err);
  }
}

/** POST /api/imports/files/:id/shares { user_ids } : partage (auteur ou admin). */
async function share(req, res, next) {
  try {
    const file = await importFileService.share(req, Number(req.params.id), req.body.user_ids);
    if (!file) return failure(res, NOT_FOUND, 404);
    return success(res, file);
  } catch (err) {
    return next(err);
  }
}

/** DELETE /api/imports/files/:id/shares/:userId : retire un partage. */
async function unshare(req, res, next) {
  try {
    const done = await importFileService.unshare(req, Number(req.params.id), Number(req.params.userId));
    if (!done) return failure(res, NOT_FOUND, 404);
    return success(res, null, 204);
  } catch (err) {
    return next(err);
  }
}

/** DELETE /api/imports/files/:id : supprime le fichier (auteur ou admin) ; les données importées restent. */
async function remove(req, res, next) {
  try {
    const deleted = await importFileService.remove(req, Number(req.params.id));
    if (!deleted) return failure(res, NOT_FOUND, 404);
    return success(res, null, 204);
  } catch (err) {
    return next(err);
  }
}

module.exports = { list, stats, upload, detail, commit, download, recipients, share, unshare, remove };
