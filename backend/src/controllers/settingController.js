const settingsService = require('../services/settingsService');
const audit = require('../services/auditService');
const { success } = require('../utils/apiResponse');

async function overview(req, res, next) {
  try {
    return success(res, await settingsService.overview());
  } catch (err) {
    return next(err);
  }
}

async function history(req, res, next) {
  try {
    return success(res, { versions: await settingsService.history(req.params.key) });
  } catch (err) {
    return next(err);
  }
}

// Une nouvelle version datée ; l'ancienne reste dans l'historique (ajout seul).
async function addVersion(req, res, next) {
  try {
    const { key } = req.params;
    const version = await audit.record(
      req,
      {
        action: 'setting.update',
        resource: 'app_settings',
        resourceId: key,
        details: (v) => ({ key, effective_from: v.effective_from, value: v.value }),
      },
      (trx) => settingsService.addVersion(req.user, key, req.body.value, req.body.effective_from, trx)
    );
    return success(res, version, 201);
  } catch (err) {
    return next(err);
  }
}

module.exports = { overview, history, addVersion };
