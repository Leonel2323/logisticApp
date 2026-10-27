const historyService = require('../services/containerHistoryService');
const { renderContainerHistory, historyFileName } = require('../services/containerHistoryPdfService');
const { success, failure } = require('../utils/apiResponse');

// Historique d'un conteneur, en lecture : le rapport d'un mouvement (action « Voir ») et l'historique
// complet en PDF. Une lecture n'est pas journalisée (comme la fiche).

const NOT_FOUND = 'Conteneur introuvable.';

async function movementReport(req, res, next) {
  try {
    const report = await historyService.movementReport(req.params.id, req.params.movementId);
    if (!report) return failure(res, NOT_FOUND, 404);
    return success(res, report);
  } catch (err) {
    return next(err);
  }
}

/** PDF de l'historique : langue demandée, sinon celle du compte ; jamais mis en cache (il change à chaque mouvement). */
async function historyPdf(req, res, next) {
  try {
    const history = await historyService.containerHistory(req.params.id);
    if (!history) return failure(res, NOT_FOUND, 404);
    const buffer = await renderContainerHistory(history, {
      language: req.query.lang ?? req.user?.language,
      generatedBy: req.user?.full_name ?? req.user?.email,
    });
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': String(buffer.length),
      'Content-Disposition': `${req.query.download === true ? 'attachment' : 'inline'}; filename="${historyFileName(history.container)}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.status(200).end(buffer);
  } catch (err) {
    return next(err);
  }
}

module.exports = { movementReport, historyPdf };
