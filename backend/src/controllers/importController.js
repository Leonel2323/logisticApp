const { readWorkbook, importRows } = require('../services/excelImportService');
const audit = require('../services/auditService');
const importLock = require('../services/importLock');
const { success, failure } = require('../utils/apiResponse');

// Une ligne nouvelle coûte ~1,8 s (une dizaine d'allers-retours Supabase via les
// modèles) : 100 lignes ≈ 3 min, sous le délai de 5 min d'une requête Node.
// Au-delà, le script CLI (sans délai) est la voie prévue.
const MAX_IMPORT_ROWS = 100;

/**
 * POST /api/imports/excel?mode=preview|commit (multipart, champ "file").
 * preview : contrôles et compteurs sans écriture ; commit : import réel.
 */
async function excel(req, res, next) {
  const dryRun = req.query.mode !== 'commit';
  // Un seul import réel à la fois (verrou partagé avec l'historique des fichiers).
  if (!dryRun && !importLock.acquire()) {
    return failure(res, 'Un import est déjà en cours. Réessayez dans quelques instants.', 409);
  }

  try {
    const { rows, ...sheet } = await readWorkbook(req.file.buffer);
    if (rows.length === 0) return failure(res, "Aucune ligne de données sous l'en-tête.", 400);
    if (rows.length > MAX_IMPORT_ROWS) {
      return failure(
        res,
        `Trop de lignes (${rows.length}) : ${MAX_IMPORT_ROWS} maximum par import depuis l'application. ` +
          'Découpez le fichier ou utilisez le script npm run import:excel.',
        400
      );
    }

    const report = await importRows(rows, { dryRun, userId: req.user.id });
    if (!dryRun) {
      const { created } = report;
      console.info(
        `[import-excel] utilisateur #${req.user.id} : ${created.bookings} booking(s), ${created.containers} conteneur(s), ` +
          `${created.movements} mouvement(s) IN, ${report.errors.length} erreur(s).`
      );
      await audit.logSafely({
        userId: req.user.id,
        action: 'import.commit',
        resource: 'imports',
        details: { file: req.file.originalname, total: report.total, created, errors: report.errors.length },
        ip: req.ip,
      });
    }

    return success(res, { file: { name: req.file.originalname, ...sheet }, report });
  } catch (err) {
    return next(err);
  } finally {
    if (!dryRun) importLock.release();
  }
}

module.exports = { excel, MAX_IMPORT_ROWS };
